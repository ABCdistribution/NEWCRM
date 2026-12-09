/** Supervision des téléphones (GET /admin/appareils, ADMIN) : types, validation de la query et formatage. */

export const STATUTS_APPAREIL = ['enRetard', 'versionObsolete', 'enErreur'] as const;
export type StatutAppareil = (typeof STATUTS_APPAREIL)[number];

export const LIMITE_APPAREILS = 25;
const LIMITE_MAX = 100;
const RECHERCHE_MAX = 100;
const PAGE_MAX = 100000;

export type AppareilRow = {
  id: string;
  utilisateur: { id: string; nom: string; role: string; secteur: string | null };
  modele: string | null;
  systeme: string | null;
  versionApp: string;
  buildApp: number | null;
  dernierContactAt: string;
  derniereSynchroAt: string | null;
  visitesEnAttente: number;
  commandesEnAttente: number;
  derniereErreur: string | null;
  enRetard: boolean;
  versionObsolete: boolean;
  enErreur: boolean;
};

export type AppareilsResult = {
  items: AppareilRow[];
  total: number;
  page: number;
  limit: number;
  indicateurs: { total: number; actifs: number; enRetard: number; versionObsolete: number; enErreur: number };
  seuilRetardHeures: number;
  versionReference: string | null;
};

export type QueryAppareils = { statut?: StatutAppareil; search?: string; page: number; limit: number };

function entier(brut: string | undefined, defaut: number, min: number, max: number): number {
  if (brut === undefined || !/^\d+$/.test(brut.trim())) return defaut;
  const n = Number(brut);
  if (!Number.isSafeInteger(n)) return defaut;
  return Math.min(max, Math.max(min, n));
}

/** Liste blanche de statut, recherche rognée à 100 caractères, page ≥ 1 et limit dans 1–100 ; valeurs invalides ignorées. */
export function validerQueryAppareils(brut: { statut?: string; search?: string; page?: string; limit?: string }): QueryAppareils {
  const statut = (STATUTS_APPAREIL as readonly string[]).includes(brut.statut ?? '')
    ? (brut.statut as StatutAppareil)
    : undefined;
  const search = (brut.search ?? '').trim().slice(0, RECHERCHE_MAX) || undefined;
  return {
    statut,
    search,
    page: entier(brut.page, 1, 1, PAGE_MAX),
    limit: entier(brut.limit, LIMITE_APPAREILS, 1, LIMITE_MAX),
  };
}

/** Durée écoulée en français (« il y a 3 h », « il y a 2 j ») ; « — » si la date est absente ou invalide. */
export function formaterRelatif(iso: string | null | undefined, maintenant: Date = new Date()): string {
  if (!iso) return '—';
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '—';
  const min = Math.floor((maintenant.getTime() - t) / 60000);
  if (min < 1) return "à l'instant";
  if (min < 60) return `il y a ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `il y a ${h} h`;
  return `il y a ${Math.floor(h / 24)} j`;
}

/** Date et heure complètes (Europe/Paris) ; « — » si absente ou invalide. */
export function formaterDateComplete(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Paris' });
}

/** Message d'erreur tronqué pour la cellule du tableau (le texte complet va en infobulle). */
export function tronquerMessage(msg: string | null | undefined, max = 80): string {
  if (!msg) return '';
  return msg.length <= max ? msg : `${msg.slice(0, max - 1).trimEnd()}…`;
}

/** Lien de l'onglet avec filtre : `statut` et `search` conservés, page remise à 1. */
export function hrefAppareils(params: { statut?: string; search?: string }): string {
  const sp = new URLSearchParams({ onglet: 'mobile' });
  if (params.statut) sp.set('statut', params.statut);
  if (params.search) sp.set('search', params.search);
  return `/admin?${sp}`;
}
