/** Journal de suivi des applis mobiles (GET /admin/mobile/journal, ADMIN) : types, validation de la query, liens. */

export const NIVEAUX_JOURNAL = ['INFO', 'AVERTISSEMENT', 'ERREUR', 'PLANTAGE'] as const;
export type NiveauJournal = (typeof NIVEAUX_JOURNAL)[number];

export const LIMITE_JOURNAL = 50;
const LIMITE_MAX = 200;
const PAGE_MAX = 100000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const JOUR = /^\d{4}-\d{2}-\d{2}$/;
const TYPE = /^[A-Za-z0-9_.:-]{1,60}$/;
const APPAREIL = /^[A-Za-z0-9_.:-]{1,100}$/;

export type JournalRow = {
  id: string;
  userId: string | null;
  displayName: string | null;
  role: string | null;
  idAppareil: string | null;
  versionApp: string | null;
  niveau: NiveauJournal;
  type: string;
  message: string;
  contexte: Record<string, unknown> | null;
  survenuLe: string;
  recuLe: string;
};

export type JournalResult = { data: JournalRow[]; total: number; page: number; limit: number };

export type JournalResume = {
  parNiveau: Record<NiveauJournal, number>;
  utilisateursEnErreur24h: number;
  dernierPlantage: { survenuLe: string; displayName: string | null; message: string } | null;
};

/** Filtres validés, tels qu'ils vivent dans l'URL (jours `yyyy-mm-dd`). */
export type FiltresJournal = {
  userId?: string;
  niveau?: string; // liste séparée par des virgules, dans la liste blanche
  type?: string;
  idAppareil?: string;
  depuis?: string;
  jusqua?: string;
  q?: string;
};
export type QueryJournal = FiltresJournal & { page: number; limit: number };

function entier(brut: string | undefined, defaut: number, min: number, max: number): number {
  if (brut === undefined || !/^\d+$/.test(brut.trim())) return defaut;
  const n = Number(brut);
  if (!Number.isSafeInteger(n)) return defaut;
  return Math.min(max, Math.max(min, n));
}

function jourValide(v: string | undefined): string | undefined {
  const s = (v ?? '').trim();
  if (!JOUR.test(s)) return undefined;
  const d = new Date(`${s}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s ? undefined : s;
}

/** Niveaux de la liste blanche, dédoublonnés, dans l'ordre canonique. */
export function validerNiveaux(brut: string | undefined): string | undefined {
  const demandes = new Set((brut ?? '').split(',').map((n) => n.trim().toUpperCase()));
  const ok = NIVEAUX_JOURNAL.filter((n) => demandes.has(n));
  return ok.length ? ok.join(',') : undefined;
}

/** Tout est validé : UUID pour la personne, liste blanche de niveaux, jetons simples pour type/appareil, jours réels. */
export function validerQueryJournal(brut: Record<string, string | undefined>): QueryJournal {
  const userId = UUID.test((brut.userId ?? '').trim()) ? brut.userId!.trim() : undefined;
  const type = TYPE.test((brut.type ?? '').trim()) ? brut.type!.trim() : undefined;
  const idAppareil = APPAREIL.test((brut.idAppareil ?? '').trim()) ? brut.idAppareil!.trim() : undefined;
  return {
    userId,
    niveau: validerNiveaux(brut.niveau),
    type,
    idAppareil,
    depuis: jourValide(brut.depuis),
    jusqua: jourValide(brut.jusqua),
    q: (brut.q ?? '').trim().slice(0, 100) || undefined,
    page: entier(brut.page, 1, 1, PAGE_MAX),
    limit: entier(brut.limit, LIMITE_JOURNAL, 1, LIMITE_MAX),
  };
}

/** Paramètres envoyés à l'API : les jours deviennent des bornes ISO (début du jour / début du lendemain, heure de Paris approchée en UTC). */
export function paramsApiJournal(q: QueryJournal): Record<string, string | number | undefined> {
  let jusqua: string | undefined;
  if (q.jusqua) {
    const d = new Date(`${q.jusqua}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 1);
    jusqua = d.toISOString();
  }
  return {
    userId: q.userId,
    niveau: q.niveau,
    type: q.type,
    idAppareil: q.idAppareil,
    depuis: q.depuis ? `${q.depuis}T00:00:00.000Z` : undefined,
    jusqua,
    q: q.q,
    page: q.page,
    limit: q.limit,
  };
}

/** Paramètres d'URL de la vue Journal (filtres seulement, sans page), vides ignorés. */
export function paramsUrlJournal(f: FiltresJournal): Record<string, string> {
  const r: Record<string, string> = { onglet: 'mobile', vue: 'journal' };
  for (const k of ['userId', 'niveau', 'type', 'idAppareil', 'depuis', 'jusqua', 'q'] as const) {
    if (f[k]) r[k] = f[k]!;
  }
  return r;
}

export function hrefJournal(f: FiltresJournal = {}): string {
  return `/admin?${new URLSearchParams(paramsUrlJournal(f))}`;
}

/** Active ou retire un niveau dans la sélection courante ; renvoie la nouvelle valeur (undefined = tous). */
export function basculerNiveau(courant: string | undefined, niveau: NiveauJournal): string | undefined {
  const set = new Set((courant ?? '').split(',').filter(Boolean));
  if (set.has(niveau)) set.delete(niveau);
  else set.add(niveau);
  return validerNiveaux([...set].join(','));
}

export const LIBELLES_NIVEAU: Record<NiveauJournal, string> = {
  INFO: 'Info',
  AVERTISSEMENT: 'Avertissement',
  ERREUR: 'Erreur',
  PLANTAGE: 'Plantage',
};

/** Contexte JSON lisible ; « — » si absent. */
export function formaterContexte(contexte: unknown): string {
  if (contexte === null || contexte === undefined) return '—';
  try {
    return JSON.stringify(contexte, null, 2);
  } catch {
    return '—';
  }
}
