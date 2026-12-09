import { NiveauClass } from '@crm/database';

/**
 * Classes d'un magasin, de la plus haute à la plus basse, sous leur forme d'affichage (contrat de l'API).
 * Les membres Prisma de A++ et A+ portent des noms internes (A_PLUS_PLUS, A_PLUS) qui ne doivent jamais sortir de l'API.
 */
export const NIVEAUX_AFFICHAGE = ['A++', 'A+', 'A', 'B', 'C', 'D', 'E', 'F', 'G'] as const;
export type NiveauAffichage = (typeof NIVEAUX_AFFICHAGE)[number];

const VERS_AFFICHAGE: Record<NiveauClass, NiveauAffichage> = {
  A_PLUS_PLUS: 'A++',
  A_PLUS: 'A+',
  A: 'A',
  B: 'B',
  C: 'C',
  D: 'D',
  E: 'E',
  F: 'F',
  G: 'G',
};

const VERS_ENUM = new Map<string, NiveauClass>(Object.entries(VERS_AFFICHAGE).map(([enumNom, aff]) => [aff, enumNom as NiveauClass]));

/** Enum Prisma -> chaîne d'affichage (« A++ », « A+ », « A »…). null / undefined sont conservés. */
export function niveauVersAffichage(n: NiveauClass | null): NiveauAffichage | null;
export function niveauVersAffichage(n: NiveauClass | null | undefined): NiveauAffichage | null | undefined;
export function niveauVersAffichage(n: NiveauClass | null | undefined): NiveauAffichage | null | undefined {
  return n == null ? (n as null | undefined) : VERS_AFFICHAGE[n];
}

/** Chaîne d'affichage (insensible à la casse et aux espaces) -> enum Prisma ; undefined si la valeur n'est pas une classe. */
export function niveauDepuisAffichage(valeur: unknown): NiveauClass | undefined {
  if (typeof valeur !== 'string') return undefined;
  return VERS_ENUM.get(valeur.trim().toUpperCase());
}

/** Ordre de tri (0 = A++ … 8 = G, 9 = sans classe), utile pour trier hors base. */
export function rangNiveau(n: NiveauClass | null | undefined): number {
  return n == null ? NIVEAUX_AFFICHAGE.length : NIVEAUX_AFFICHAGE.indexOf(VERS_AFFICHAGE[n]);
}

/**
 * Parcourt une réponse JSON et remplace, dans les clés `niveauClass` et `classe`, les noms internes de l'enum par les
 * libellés d'affichage. Filet de sécurité global (intercepteur) : les valeurs déjà converties passent inchangées.
 */
const CLES_NIVEAU = new Set(['niveauClass', 'classe']);
export function convertirNiveauxDansReponse(valeur: unknown): unknown {
  if (Array.isArray(valeur)) return valeur.map(convertirNiveauxDansReponse);
  if (valeur === null || typeof valeur !== 'object' || valeur instanceof Date || Buffer.isBuffer(valeur)) return valeur;
  const proto = Object.getPrototypeOf(valeur);
  if (proto !== Object.prototype && proto !== null) return valeur;
  const sortie: Record<string, unknown> = {};
  for (const [cle, v] of Object.entries(valeur)) {
    sortie[cle] = CLES_NIVEAU.has(cle) && typeof v === 'string' && v in VERS_AFFICHAGE ? VERS_AFFICHAGE[v as NiveauClass] : convertirNiveauxDansReponse(v);
  }
  return sortie;
}

/**
 * Fragment `data` Prisma pour écrire la classe d'un client : absent (`undefined`) = inchangée, `null` = effacée,
 * sinon la valeur d'enum correspondant à la chaîne d'affichage (« A++ », « A+ », « A »…).
 */
export function donneeNiveau(valeur: string | null | undefined): { niveauClass?: NiveauClass | null } {
  if (valeur === undefined) return {};
  if (valeur === null) return { niveauClass: null };
  return { niveauClass: niveauDepuisAffichage(valeur) };
}
