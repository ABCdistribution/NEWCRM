import { normaliserPageChangements, normaliserPageCommandes, normaliserStatut } from './logistique.normalisation';
import { DeliveryFlowClient, ErreurDeliveryFlow, PageChangements, PageCommandes, StatutApi } from './logistique.types';

export interface OptionsClientHttp {
  /** Remplaçable dans les tests. */
  fetchImpl?: typeof fetch;
  attendre?: (ms: number) => Promise<void>;
  maintenant?: () => number;
  /** Délai maximal d'une requête. */
  delaiMs?: number;
  /** Plafond d'appels par minute (l'API en accepte 60 par jeton : marge de sécurité). */
  appelsParMinute?: number;
  /** Attente maximale acceptée sur un Retry-After pour rester dans la même exécution. */
  attenteMaxMs?: number;
  /** Nombre de nouvelles tentatives après un 429 dans la même exécution. */
  tentatives429?: number;
}

const attendreParDefaut = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Client HTTP de l'API DeliveryFlow CRM v1 (GET uniquement ; la base d'URL porte déjà le préfixe de version). Le jeton ne sert que dans l'en-tête Authorization ; ni lui,
 * ni l'URL, ni les curseurs ne figurent dans les messages d'erreur ou les journaux.
 */
export class ClientHttpDeliveryFlow implements DeliveryFlowClient {
  private readonly fetchImpl: typeof fetch;
  private readonly attendre: (ms: number) => Promise<void>;
  private readonly maintenant: () => number;
  private readonly delaiMs: number;
  private readonly appelsParMinute: number;
  private readonly attenteMaxMs: number;
  private readonly tentatives429: number;
  private readonly appels: number[] = [];

  constructor(
    private readonly baseUrl: string,
    private readonly token: string,
    options: OptionsClientHttp = {},
  ) {
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.attendre = options.attendre ?? attendreParDefaut;
    this.maintenant = options.maintenant ?? Date.now;
    this.delaiMs = options.delaiMs ?? 30_000;
    this.appelsParMinute = options.appelsParMinute ?? 50;
    this.attenteMaxMs = options.attenteMaxMs ?? 120_000;
    this.tentatives429 = options.tentatives429 ?? 2;
  }

  async statut(): Promise<StatutApi> {
    const r = normaliserStatut(await this.get('/status', {}));
    if (!r) throw new ErreurDeliveryFlow('INDISPONIBLE', 'réponse DeliveryFlow inattendue (statut invalide)');
    return r;
  }

  async pageCommandes(arg: { flow: string; cursor?: string; limit?: number }): Promise<PageCommandes> {
    const params: Record<string, string> = { flow: arg.flow, limit: String(arg.limit ?? 100) };
    if (arg.cursor) params.cursor = arg.cursor;
    const page = normaliserPageCommandes(await this.get('/orders', params), arg.flow);
    if (!page) throw new ErreurDeliveryFlow('INDISPONIBLE', 'réponse DeliveryFlow inattendue (enveloppe de page invalide)');
    return page;
  }

  async pageChangements(arg: { since: string; limit?: number }): Promise<PageChangements> {
    const page = normaliserPageChangements(await this.get('/changes', { since: arg.since, limit: String(arg.limit ?? 100) }));
    if (!page) throw new ErreurDeliveryFlow('INDISPONIBLE', 'réponse DeliveryFlow inattendue (enveloppe de changements invalide)');
    return page;
  }

  /** Respecte le plafond d'appels par minute (fenêtre glissante). */
  private async limiter(): Promise<void> {
    for (;;) {
      const t = this.maintenant();
      while (this.appels.length > 0 && t - this.appels[0] >= 60_000) this.appels.shift();
      if (this.appels.length < this.appelsParMinute) {
        this.appels.push(t);
        return;
      }
      await this.attendre(Math.max(50, 60_000 - (t - this.appels[0])));
    }
  }

  private async get(chemin: string, params: Record<string, string>): Promise<unknown> {
    const requete = new URLSearchParams(params).toString();
    const url = `${this.baseUrl}${chemin}${requete ? `?${requete}` : ''}`;

    for (let tentative = 0; ; tentative++) {
      await this.limiter();

      let reponse: Response;
      try {
        reponse = await this.fetchImpl(url, {
          method: 'GET',
          headers: { Authorization: `Bearer ${this.token}`, Accept: 'application/json' },
          redirect: 'error', // ne jamais suivre une redirection avec le jeton
          signal: AbortSignal.timeout(this.delaiMs),
        });
      } catch (e) {
        // Le message natif peut contenir l'URL : on ne garde que la nature de l'erreur.
        const nom = e instanceof Error ? e.name : '';
        const code = (e as { cause?: { code?: unknown } })?.cause?.code;
        const nature =
          nom === 'TimeoutError' || nom === 'AbortError' ? 'délai dépassé' : typeof code === 'string' ? code : 'inconnue';
        throw new ErreurDeliveryFlow('INDISPONIBLE', `erreur réseau (${nature})`);
      }

      const statut = reponse.status;
      let texteReponse = '';
      try {
        texteReponse = await reponse.text();
      } catch {
        throw new ErreurDeliveryFlow('INDISPONIBLE', `lecture de la réponse impossible (HTTP ${statut})`, statut);
      }
      let json: unknown;
      try {
        json = texteReponse ? JSON.parse(texteReponse) : undefined;
      } catch {
        json = undefined;
      }

      if (statut >= 200 && statut < 300) {
        if (json === undefined) throw new ErreurDeliveryFlow('INDISPONIBLE', `réponse non JSON (HTTP ${statut})`, statut);
        return json;
      }

      const code = codeErreur(json);
      const suffixe = code ? ` ${code}` : '';

      if (statut === 429) {
        const retry = delaiRetryAfter(reponse.headers.get('retry-after'), this.maintenant());
        if (tentative < this.tentatives429 && retry <= this.attenteMaxMs) {
          await this.attendre(retry);
          continue;
        }
        throw new ErreurDeliveryFlow('LIMITE', `limite d'appels atteinte (HTTP 429${suffixe})`, 429, retry);
      }
      if (statut === 401) throw new ErreurDeliveryFlow('AUTH', `authentification refusée (HTTP 401${suffixe})`, 401);
      // 403 : filtre d'adresses IP du reverse proxy (erreur de configuration côté réseau), pas un défaut de jeton.
      if (statut === 403) throw new ErreurDeliveryFlow('ACCES', `accès refusé par le serveur (HTTP 403${suffixe}), filtre réseau à vérifier`, 403);
      if (statut === 410) throw new ErreurDeliveryFlow('RESYNC', `resynchronisation requise (HTTP 410${suffixe})`, 410);
      if (statut === 400) {
        const t = code !== null && code.includes('CURSOR') ? 'CURSEUR_INVALIDE' : 'REQUETE';
        throw new ErreurDeliveryFlow(t, `requête refusée (HTTP 400${suffixe})`, 400);
      }
      // 404 : API non déployée / route inconnue ; 5xx : indisponibilité. Réessai plus tard, état intact.
      if (statut === 404 || statut >= 500) {
        throw new ErreurDeliveryFlow('INDISPONIBLE', `API indisponible (HTTP ${statut}${suffixe})`, statut);
      }
      throw new ErreurDeliveryFlow('REQUETE', `réponse inattendue (HTTP ${statut}${suffixe})`, statut);
    }
  }
}

/**
 * Code d'erreur de l'API (ex. `RESYNC_REQUIRED`) : lu dans `code` (forme observée en réel), dans `error.code` (forme
 * documentée) ou dans `error` s'il est une chaîne ; accepté seulement s'il a la forme d'un code.
 */
export function codeErreur(json: unknown): string | null {
  if (typeof json !== 'object' || json === null) return null;
  const j = json as { code?: unknown; error?: unknown };
  const candidats: unknown[] = [j.code];
  if (typeof j.error === 'object' && j.error !== null) candidats.push((j.error as { code?: unknown }).code);
  else candidats.push(j.error);
  for (const c of candidats) if (typeof c === 'string' && /^[A-Z][A-Z_]{2,40}$/.test(c)) return c;
  return null;
}

/** Retry-After en secondes ou en date HTTP ; 30 s par défaut, plancher 1 s. */
export function delaiRetryAfter(entete: string | null, maintenant: number): number {
  if (entete) {
    const s = entete.trim();
    if (/^\d+(\.\d+)?$/.test(s)) return Math.max(1000, Math.round(Number(s) * 1000));
    const t = Date.parse(s);
    if (!Number.isNaN(t)) return Math.max(1000, t - maintenant);
  }
  return 30_000;
}
