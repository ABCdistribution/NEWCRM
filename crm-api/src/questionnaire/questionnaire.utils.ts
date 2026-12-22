import { BadRequestException } from '@nestjs/common';

export const OPTIONS_MIN = 2;
export const OPTIONS_MAX = 12;
export const OPTION_LONGUEUR_MAX = 100;

/**
 * Options d'une question à choix multiple : rognées, 2 à 12, 1 à 100 caractères, sans doublon (insensible à la casse).
 * Lève une 400 en français sinon.
 */
export function normaliserOptions(brutes: unknown): string[] {
  if (!Array.isArray(brutes)) {
    throw new BadRequestException(`Une question à choix multiple demande ${OPTIONS_MIN} à ${OPTIONS_MAX} choix`);
  }
  const options: string[] = [];
  const vues = new Set<string>();
  for (const o of brutes) {
    if (typeof o !== 'string') throw new BadRequestException('Chaque choix doit être un texte');
    const t = o.trim();
    if (t.length < 1 || t.length > OPTION_LONGUEUR_MAX) {
      throw new BadRequestException(`Chaque choix doit faire 1 à ${OPTION_LONGUEUR_MAX} caractères`);
    }
    const cle = t.toLowerCase();
    if (vues.has(cle)) throw new BadRequestException(`Le choix « ${t} » est en double`);
    vues.add(cle);
    options.push(t);
  }
  if (options.length < OPTIONS_MIN || options.length > OPTIONS_MAX) {
    throw new BadRequestException(`Une question à choix multiple demande ${OPTIONS_MIN} à ${OPTIONS_MAX} choix`);
  }
  return options;
}

/**
 * Réponse à une question à choix multiple : chaîne JSON d'un tableau de 0 à 12 chaînes de 1 à 100 caractères.
 * Renvoie la valeur à stocker (JSON compact), ou lève une 400 en français.
 */
export function normaliserReponseChoixMultiple(valeur: string): string {
  let v: unknown;
  try {
    v = JSON.parse(valeur);
  } catch {
    throw new BadRequestException('Réponse à choix multiple invalide : un tableau JSON de textes est attendu');
  }
  if (
    !Array.isArray(v) ||
    v.length > OPTIONS_MAX ||
    v.some((x) => typeof x !== 'string' || x.length < 1 || x.length > OPTION_LONGUEUR_MAX)
  ) {
    throw new BadRequestException(
      `Réponse à choix multiple invalide : ${OPTIONS_MAX} choix au plus, de 1 à ${OPTION_LONGUEUR_MAX} caractères`,
    );
  }
  return JSON.stringify(v);
}

/** Une réponse à choix multiple est « renseignée » si elle contient au moins un choix. */
export function reponseChoixMultipleRenseignee(valeur: string): boolean {
  try {
    const v: unknown = JSON.parse(valeur);
    return Array.isArray(v) && v.length > 0;
  } catch {
    return false;
  }
}
