/**
 * Objectif MENSUEL d'un magasin : `ciblesMois[mois - 1]` (12 montants, janvier = index 0) lorsque le tableau est complet,
 * sinon repli sur `cibleCa / 12`. `mois` va de 1 à 12 (mois du calendrier courant, quelle que soit l'année d'objectif).
 */
export interface ObjectifMensuelSource {
  cibleCa: unknown;
  ciblesMois?: unknown[] | null;
}

export function cibleDuMois(o: ObjectifMensuelSource, mois: number): number {
  const m = Math.min(12, Math.max(1, Math.trunc(mois)));
  if (Array.isArray(o.ciblesMois) && o.ciblesMois.length === 12) {
    const v = Number(o.ciblesMois[m - 1]);
    if (Number.isFinite(v)) return v;
  }
  return Number(o.cibleCa) / 12;
}

/** Somme des objectifs du mois d'une liste de lignes `objectifs`. */
export function sommeCiblesDuMois(lignes: ObjectifMensuelSource[], mois: number): number {
  return lignes.reduce((s, o) => s + cibleDuMois(o, mois), 0);
}

/** `ciblesMois` en tableau de 12 nombres, ou `[]` si absent / incomplet. */
export function ciblesMoisNombres(o: { ciblesMois?: unknown[] | null }): number[] {
  return Array.isArray(o.ciblesMois) && o.ciblesMois.length === 12 ? o.ciblesMois.map((v) => Number(v)) : [];
}
