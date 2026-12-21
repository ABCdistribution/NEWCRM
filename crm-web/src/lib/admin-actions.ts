'use server';

import { revalidatePath } from 'next/cache';
import { ApiIndisponibleError, serverFetch, listFichiersDepot } from './api';
import { exigerRole, messageRefus } from './roles';
import { messageErreurApi } from './erreurs-api';
import { TYPES_MINOS, typeMinos } from './minos';

/** Console d'administration : réservée au rôle ADMIN (chaque action rappelle la garde). */
const ADMIN = ['ADMIN'] as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ROLES_VALIDES = ['COMMERCIAL', 'CHEF_SECTEUR', 'ADMIN', 'DIRECTEUR_REGIONAL', 'DIRECTION', 'ADV', 'MARKETING'];

const REFUSE = 'Accès refusé : action réservée aux administrateurs.';
const INJOIGNABLE = "Impossible de joindre l'API.";
/** Délai de /sync/ad dépassé (180 s, voir api.ts) : l'API a pu mener la synchro à terme sans que l'écran le sache. */
const SYNCHRO_SANS_REPONSE =
  "La synchronisation n'a pas répondu en 3 minutes. Elle a pu aboutir malgré tout : vérifiez la liste des utilisateurs avant de la relancer.";
/** 503 de /sync/ad : seule la lecture de l'annuaire peut le produire, avant toute écriture en base. */
const ANNUAIRE_INJOIGNABLE =
  "L'annuaire Active Directory est injoignable depuis le serveur (réseau ou VPN ?). Rien n'a été modifié : réessayez dans un instant.";

/** Contrôle de rôle d'une action : renvoie un message d'erreur si l'accès est refusé. */
async function refus(): Promise<string | null> {
  try {
    await exigerRole(ADMIN);
    return null;
  } catch (e) {
    return messageRefus(e, REFUSE);
  }
}

/**
 * Message d'erreur affichable pour une réponse d'API en échec (401, 5xx : texte fixe sans relayer le message de
 * l'API, validation traduite : erreurs-api.ts). `contexte` n'alimente que le journal du serveur.
 */
const messageErreur = (res: Response, contexte: string): Promise<string> => messageErreurApi(res, `admin : ${contexte}`);

/** PATCH /users/:id ; renvoie un message d'erreur (français) ou null si succès. */
async function patchUser(userId: string, payload: Record<string, unknown>): Promise<string | null> {
  const interdit = await refus();
  if (interdit) return interdit;
  if (!UUID.test(userId)) return 'Utilisateur invalide.';
  let res: Response;
  try {
    res = await serverFetch(`/users/${encodeURIComponent(userId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    return INJOIGNABLE;
  }
  if (!res.ok) return messageErreur(res, 'modification d’un utilisateur');
  revalidatePath('/admin');
  return null;
}

/** Change le rôle d'un utilisateur. Renvoie un message d'erreur ou null. */
export async function setUserRole(formData: FormData): Promise<string | null> {
  const role = String(formData.get('role') ?? '');
  if (!ROLES_VALIDES.includes(role)) return 'Rôle invalide.';
  return patchUser(String(formData.get('userId') ?? ''), { role });
}

/** Active / désactive un utilisateur. Renvoie un message d'erreur ou null. */
export async function setUserActive(formData: FormData): Promise<string | null> {
  const isActive = String(formData.get('isActive') ?? '') === 'true';
  return patchUser(String(formData.get('userId') ?? ''), { isActive });
}

/** Rattache un utilisateur à un secteur ('' = détacher). Renvoie un message d'erreur ou null. */
export async function setUserSecteur(formData: FormData): Promise<string | null> {
  const secteurId = String(formData.get('secteurId') ?? '');
  if (secteurId && !UUID.test(secteurId)) return 'Secteur invalide.';
  return patchUser(String(formData.get('userId') ?? ''), { secteurId: secteurId || null });
}

export type SynchroMinosState = {
  lance: boolean;
  error: string | null;
  fichiers: { nom: string; type: string | null; ok: boolean; message: string | null }[];
};

/**
 * Synchro Minos manuelle : met en file chaque fichier d'interface reconnu (CLI_, ART_, ARB_) de la zone d'échange,
 * dans l'ordre clients → articles → arborescence. L'intégration est asynchrone : le détail (lignes, rejets, durée)
 * apparaît dans le rapport au fil du traitement. Seuls les fichiers réellement présents dans la zone sont acceptés.
 */
export async function lancerSynchroMinos(_prev: SynchroMinosState, formData: FormData): Promise<SynchroMinosState> {
  const interdit = await refus();
  if (interdit) return { lance: false, error: interdit, fichiers: [] };

  const demandes = new Set(formData.getAll('chemin').map(String));
  const depot = await listFichiersDepot();
  if (!depot) return { lance: false, error: "Zone d'échange inaccessible : l'API est-elle démarrée ?", fichiers: [] };

  const aTraiter = depot.fichiers
    .filter((f) => demandes.has(f.chemin) && typeMinos(f.nom) !== null)
    .sort((a, b) => TYPES_MINOS[typeMinos(a.nom)!].ordre - TYPES_MINOS[typeMinos(b.nom)!].ordre || a.nom.localeCompare(b.nom));
  if (aTraiter.length === 0) return { lance: false, error: 'Aucun fichier reconnu à intégrer.', fichiers: [] };

  const fichiers: SynchroMinosState['fichiers'] = [];
  for (const f of aTraiter) {
    const type = typeMinos(f.nom)!;
    try {
      const res = await serverFetch(`/import/minos/${TYPES_MINOS[type].route}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filePath: f.chemin }),
      });
      if (res.ok) fichiers.push({ nom: f.nom, type, ok: true, message: null });
      else fichiers.push({ nom: f.nom, type, ok: false, message: await messageErreur(res, `synchro Minos ${type}`) });
    } catch {
      fichiers.push({ nom: f.nom, type, ok: false, message: INJOIGNABLE });
    }
  }
  revalidatePath('/admin');
  return { lance: true, error: null, fichiers };
}

export type AdSyncState = {
  error: string | null;
  ok: boolean;
  stats?: {
    lus: number;
    crees: number;
    maj: number;
    photos?: number;
    /** Photos manquantes reprises de l'annuaire intranet (absent des anciennes réponses de l'API). */
    photosAnnuaire?: number;
    directeursLies: number;
    sansRegion: string[];
    sansManager: string[];
    conflitsIdRepr: string[];
    /** « login (code) » : codes repris à un compte désactivé ou absent de l'AD (absent des anciennes versions de l'API). */
    codesLiberes?: string[];
    /** Lecture de l'AD plafonnée à sa limite : des comptes ont pu être ignorés (absent des anciennes versions de l'API). */
    tronque?: boolean;
  };
};

/** Synchronise la force de vente française depuis l'AD (comptes, régions, hiérarchie). */
export async function syncAd(_prev: AdSyncState, _formData: FormData): Promise<AdSyncState> {
  const interdit = await refus();
  if (interdit) return { error: interdit, ok: false };
  let res: Response;
  try {
    res = await serverFetch('/sync/ad', { method: 'POST' });
  } catch (e) {
    const delaiDepasse = e instanceof ApiIndisponibleError && (e.cause as { name?: unknown } | undefined)?.name === 'TimeoutError';
    return { error: delaiDepasse ? SYNCHRO_SANS_REPONSE : INJOIGNABLE, ok: false };
  }
  if (res.status === 503) return { error: ANNUAIRE_INJOIGNABLE, ok: false };
  if (!res.ok) return { error: await messageErreur(res, 'synchronisation AD'), ok: false };
  // Corps illisible malgré un statut 2xx (proxy, coupure en cours de réponse) : la synchro a pu avoir lieu,
  // on le dit au lieu de laisser l'exception remonter à l'écran d'erreur.
  const stats = (await res.json().catch(() => null)) as AdSyncState['stats'] | null;
  revalidatePath('/admin');
  if (!stats) {
    return { error: "La synchronisation a répondu, mais le compte rendu est illisible. Vérifiez la liste des utilisateurs.", ok: false };
  }
  return { error: null, ok: true, stats };
}
