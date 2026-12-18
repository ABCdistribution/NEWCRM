import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { User } from '@crm/database';

/** Format strict accepté pour l'identifiant d'une demande externe (pas forcément un UUID). */
export const FORMAT_ID_DEMANDE = /^[A-Za-z0-9_-]{1,64}$/;

const DELAI_MS = 8_000;

export interface ConfigKilometrage {
  actif: boolean;
  baseUrl: string | null;
  cle: string | null;
}

/** Lit CRM_API_KEY et KILOMETRAGE_API_URL ; l'une des deux absente (ou URL invalide) = désactivé. */
export function lireConfigKilometrage(env: NodeJS.ProcessEnv = process.env): ConfigKilometrage {
  const brut = env.KILOMETRAGE_API_URL?.trim();
  const cle = env.CRM_API_KEY?.trim();
  const inactif: ConfigKilometrage = { actif: false, baseUrl: null, cle: null };
  if (!brut || !cle) return inactif;
  try {
    const url = new URL(brut);
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) return inactif;
    url.username = '';
    url.password = '';
    url.search = '';
    url.hash = '';
    return { actif: true, baseUrl: url.toString().replace(/\/+$/, ''), cle };
  } catch {
    return inactif;
  }
}

/** Login transmis au système externe : toujours celui de l'utilisateur en base (identifiant AD, sinon email). */
export function loginDe(user: Pick<User, 'username' | 'email'>): string | null {
  return user.username?.trim() || user.email?.trim() || null;
}

@Injectable()
export class KilometrageService {
  private readonly logger = new Logger(KilometrageService.name);
  private readonly config = lireConfigKilometrage();

  constructor() {
    if (!this.config.actif) this.logger.log('Relevés kilométriques désactivés (KILOMETRAGE_API_URL ou CRM_API_KEY absente).');
  }

  /** Relevés à faire du promoteur connecté ; liste vide si désactivé, sans campagne ou login inconnu côté flotte. */
  async demandes(user: User): Promise<DemandeReleve[]> {
    const { baseUrl } = this.config;
    const login = loginDe(user);
    if (!this.config.actif || !baseUrl || !login) return [];
    const r = await this.appeler('GET', `${baseUrl}/api/integrations/crm/mileage-requests?login=${encodeURIComponent(login)}`);
    if (r.statut === 404) return [];
    if (r.statut >= 200 && r.statut < 300) return extraireListe(r.json).map(normaliserDemande).filter((d): d is DemandeReleve => d !== null);
    throw this.erreurExterne(r.statut);
  }

  /** Enregistre un relevé pour le compte du promoteur connecté. */
  async releve(idDemande: string, km: number, user: User): Promise<{ ok: true }> {
    const { baseUrl } = this.config;
    if (!this.config.actif || !baseUrl) {
      throw new ServiceUnavailableException('Le relevé kilométrique n\'est pas disponible pour le moment.');
    }
    if (!FORMAT_ID_DEMANDE.test(idDemande)) throw new BadRequestException('Identifiant de demande invalide.');
    const login = loginDe(user);
    if (!login) throw new BadRequestException('Votre compte n\'a pas d\'identifiant utilisable pour ce relevé.');

    // Garde-fou propre au CRM : la demande doit figurer dans la liste de ce promoteur (la flotte contrôle aussi).
    const miennes = await this.demandes(user);
    if (!miennes.some((d) => d.id === idDemande)) {
      throw new NotFoundException('Demande de relevé introuvable ou non rattachée à votre compte.');
    }
    const r = await this.appeler(
      'POST',
      `${baseUrl}/api/integrations/crm/mileage-requests/${encodeURIComponent(idDemande)}/submit`,
      { login, km },
    );
    if (r.statut >= 200 && r.statut < 300) {
      if (typeof r.json === 'object' && r.json !== null && (r.json as Record<string, unknown>).success === false) {
        throw new UnprocessableEntityException(messageExterne(r.json) ?? 'Relevé refusé par le système de flotte.');
      }
      return { ok: true };
    }
    if (r.statut === 404) throw new NotFoundException('Demande de relevé introuvable ou non rattachée à votre compte.');
    if (r.statut === 400 || r.statut === 409 || r.statut === 422) {
      throw new UnprocessableEntityException(
        messageExterne(r.json) ??
          'Relevé refusé : le kilométrage est inférieur au dernier relevé connu, ou le véhicule n\'est pas rattaché à votre compte.',
      );
    }
    throw this.erreurExterne(r.statut);
  }

  private erreurExterne(statut: number): Error {
    // 401 = clé refusée : défaut de configuration, jamais détaillé au client.
    this.logger.warn(`Système de flotte : réponse HTTP ${statut}`);
    return new BadGatewayException('Le système de gestion de flotte est momentanément indisponible. Réessayez plus tard.');
  }

  /** Appel HTTP à délai court ; ni la clé ni l'URL ne figurent dans les journaux. */
  private async appeler(methode: 'GET' | 'POST', url: string, corps?: unknown): Promise<{ statut: number; json: unknown }> {
    let reponse: Response;
    try {
      reponse = await fetch(url, {
        method: methode,
        headers: {
          'X-Api-Key': this.config.cle ?? '',
          Accept: 'application/json',
          ...(corps !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body: corps !== undefined ? JSON.stringify(corps) : undefined,
        redirect: 'error', // ne jamais suivre une redirection avec la clé
        signal: AbortSignal.timeout(DELAI_MS),
      });
    } catch (e) {
      const nom = e instanceof Error ? e.name : '';
      this.logger.warn(`Système de flotte injoignable (${nom === 'TimeoutError' || nom === 'AbortError' ? 'délai dépassé' : 'erreur réseau'})`);
      throw new BadGatewayException('Le système de gestion de flotte est injoignable. Réessayez plus tard.');
    }
    let json: unknown;
    try {
      const texte = await reponse.text();
      json = texte ? JSON.parse(texte) : undefined;
    } catch {
      json = undefined;
    }
    return { statut: reponse.status, json };
  }
}

/** Accepte un tableau, ou une enveloppe `{ items | data | requests: [] }` ; tout le reste donne une liste vide. */
export function extraireListe(json: unknown): unknown[] {
  if (Array.isArray(json)) return json;
  if (typeof json === 'object' && json !== null) {
    for (const cle of ['items', 'data', 'requests']) {
      const v = (json as Record<string, unknown>)[cle];
      if (Array.isArray(v)) return v;
    }
  }
  return [];
}

/** Relevé à faire, sous la forme que lit l'application mobile. */
export interface DemandeReleve {
  id: string;
  periode: string | null;
  immatriculation: string;
  libelle: string | null;
  kilometrageActuel: number | null;
  /** Dernier instant d'acceptation, « yyyy-mm-dd hh:mm:ss » (heure de Paris). */
  limite: string | null;
}

const texte = (v: unknown, max = 100): string | null =>
  typeof v === 'string' && v.trim() !== '' ? v.trim().slice(0, max) : null;

/** Ligne `requests[]` du système de flotte → [DemandeReleve] ; une ligne sans identifiant ou sans plaque est ignorée. */
export function normaliserDemande(brut: unknown): DemandeReleve | null {
  if (typeof brut !== 'object' || brut === null) return null;
  const d = brut as Record<string, unknown>;
  const v = (typeof d.vehicle === 'object' && d.vehicle !== null ? d.vehicle : {}) as Record<string, unknown>;
  const id = typeof d.request_id === 'number' || typeof d.request_id === 'string' ? String(d.request_id) : null;
  const plaque = texte(v.immatriculation, 20);
  if (!id || !FORMAT_ID_DEMANDE.test(id) || !plaque) return null;
  const km = typeof v.kilometrage_actuel === 'number' && Number.isFinite(v.kilometrage_actuel) ? Math.round(v.kilometrage_actuel) : null;
  return {
    id,
    periode: texte(d.period, 10),
    immatriculation: plaque,
    libelle: texte(v.label),
    kilometrageActuel: km,
    limite: texte(d.deadline, 25),
  };
}

/** Message d'erreur en français de la flotte (`{ success: false, code, message }`), borné ; sinon null. */
function messageExterne(json: unknown): string | null {
  if (typeof json !== 'object' || json === null) return null;
  return texte((json as Record<string, unknown>).message, 200);
}
