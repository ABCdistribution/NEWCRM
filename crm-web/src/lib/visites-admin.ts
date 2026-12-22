/** Types de question du questionnaire de fin de visite (enum `TypeQuestion` de l'API). */
export const TYPES_QUESTION = ['CASE_A_COCHER', 'TEXTE', 'NOMBRE', 'NOTE_1_5', 'CHOIX_MULTIPLE'] as const;
export type TypeQuestion = (typeof TYPES_QUESTION)[number];

export const LIBELLES_TYPE: Record<TypeQuestion, string> = {
  CASE_A_COCHER: 'Case à cocher',
  TEXTE: 'Texte libre',
  NOMBRE: 'Nombre',
  NOTE_1_5: 'Note de 1 à 5',
  CHOIX_MULTIPLE: 'Choix multiple',
};

/** Longueurs maximales des libellés (DTO de l'API). */
export const LONGUEUR_QUESTION = 300;
export const LONGUEUR_RAISON = 200;
/** Bornes des choix d'une question à choix multiple (DTO de l'API). */
export const OPTIONS_MIN = 2;
export const OPTIONS_MAX = 12;
export const LONGUEUR_OPTION = 100;

export type QuestionVisite = {
  id: string;
  libelle: string;
  type: TypeQuestion;
  ordre: number;
  obligatoire: boolean;
  actif: boolean;
  /** Choix proposés (vide hors choix multiple). */
  options?: string[];
  _count: { reponses: number };
};

export type RaisonAbsenceCommande = {
  id: string;
  libelle: string;
  ordre: number;
  actif: boolean;
  _count: { visites: number };
};

export function typeQuestionValide(valeur: string): valeur is TypeQuestion {
  return (TYPES_QUESTION as readonly string[]).includes(valeur);
}

export function directionValide(valeur: string): valeur is 'haut' | 'bas' {
  return valeur === 'haut' || valeur === 'bas';
}

/** Libellé nettoyé, ou message d'erreur s'il est vide ou trop long. */
export function controlerLibelle(
  brut: string,
  max: number,
): { libelle: string; erreur: null } | { libelle: null; erreur: string } {
  const libelle = brut.trim();
  if (!libelle) return { libelle: null, erreur: 'Le libellé est obligatoire.' };
  if (libelle.length > max) return { libelle: null, erreur: `Le libellé est limité à ${max} caractères.` };
  return { libelle, erreur: null };
}

/**
 * Choix d'une question à choix multiple saisis « un par ligne » : lignes nettoyées (trim, lignes vides
 * ignorées), 2 à 12 choix de 100 caractères au plus, sans doublon (insensible à la casse).
 */
export function controlerOptions(
  brut: string,
): { options: string[]; erreur: null } | { options: null; erreur: string } {
  const options = brut
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (options.length < OPTIONS_MIN) return { options: null, erreur: `Indiquez au moins ${OPTIONS_MIN} choix.` };
  if (options.length > OPTIONS_MAX) return { options: null, erreur: `Au plus ${OPTIONS_MAX} choix sont permis.` };
  if (options.some((o) => o.length > LONGUEUR_OPTION))
    return { options: null, erreur: `Chaque choix est limité à ${LONGUEUR_OPTION} caractères.` };
  const vus = new Set<string>();
  for (const o of options) {
    const cle = o.toLowerCase();
    if (vus.has(cle)) return { options: null, erreur: `Le choix « ${o} » est en double.` };
    vus.add(cle);
  }
  return { options, erreur: null };
}
