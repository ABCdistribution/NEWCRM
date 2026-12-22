/** Fonctions pures du journal mobile (assainissement), testables sans Nest ni base. */

export const NIVEAUX_JOURNAL = ['INFO', 'AVERTISSEMENT', 'ERREUR', 'PLANTAGE'] as const;
export const TAILLE_MAX_MESSAGE = 1000;
export const TAILLE_MAX_CONTEXTE = 4096;
export const PROFONDEUR_MAX_CONTEXTE = 8;

const CLES_SENSIBLES = ['password', 'motdepasse', 'token', 'jeton', 'authorization', 'secret', 'cookie'];

/** Une clé est sensible si son nom (sans tiret, souligné ni espace, insensible à la casse) contient un mot sensible. */
export function cleSensible(cle: string): boolean {
  const n = cle.toLowerCase().replace(/[\s_-]/g, '');
  return CLES_SENSIBLES.some((s) => n.includes(s));
}

/** Retire récursivement toute clé sensible ; borne la profondeur. */
export function assainirValeur(v: unknown, profondeur = 0): unknown {
  if (v === null || typeof v !== 'object') return typeof v === 'function' || typeof v === 'symbol' ? null : v;
  if (profondeur >= PROFONDEUR_MAX_CONTEXTE) return '[profondeur max]';
  if (Array.isArray(v)) return v.map((x) => assainirValeur(x, profondeur + 1));
  const sortie: Record<string, unknown> = {};
  for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
    if (cleSensible(k)) continue;
    sortie[k] = assainirValeur(val, profondeur + 1);
  }
  return sortie;
}

/** Contexte assaini ; au-delà de 4 Ko sérialisé, remplacé par un aperçu tronqué. */
export function assainirContexte(contexte: unknown): Record<string, unknown> | null {
  if (contexte === undefined || contexte === null || typeof contexte !== 'object' || Array.isArray(contexte)) return null;
  const propre = assainirValeur(contexte) as Record<string, unknown>;
  const json = JSON.stringify(propre);
  if (json.length <= TAILLE_MAX_CONTEXTE) return propre;
  return { _tronque: true, apercu: json.slice(0, 1000) };
}

/** Motifs de secrets qu'un message d'erreur pourrait contenir par mégarde (jeton JWT, en-tête Bearer, `password=…`). */
const MOTIFS_SECRETS: [RegExp, string][] = [
  [/eyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{4,}/g, '[jeton]'],
  [/Bearer\s+[\w.~+/=-]+/gi, 'Bearer [jeton]'],
  [/(password|passwd|motdepasse|mot_de_passe|token|jeton|secret|authorization)(["']?\s*[:=]\s*["']?)[^\s"',;&}]+/gi, '$1$2[masqué]'],
];

/** Message sans jeton ni mot de passe (même si l'appli les a déjà masqués : on ne se fie pas au client), tronqué. */
export function assainirMessage(m: string): string {
  let t = m;
  for (const [motif, remplacement] of MOTIFS_SECRETS) t = t.replace(motif, remplacement);
  return t.slice(0, TAILLE_MAX_MESSAGE);
}

const SEPT_JOURS_MS = 7 * 24 * 3600_000;
const TOLERANCE_FUTUR_MS = 5 * 60_000;

/** Date du téléphone bornée : plus de 7 jours dans le passé ou dans le futur (> 5 min) = maintenant. */
export function bornerDate(iso: string, maintenant = new Date()): Date {
  const d = new Date(iso);
  const t = d.getTime();
  if (Number.isNaN(t) || t < maintenant.getTime() - SEPT_JOURS_MS || t > maintenant.getTime() + TOLERANCE_FUTUR_MS) {
    return maintenant;
  }
  return d;
}
