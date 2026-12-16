// Objectif de CA d'un client comparé à son réalisé (fiche client), sans accès base : règles de choix de l'année
// et calculs des taux.

export type ObjectifAnnuel = { annee: number; cibleCa: number };

export type ObjectifClient = {
  /** Année de l'objectif retenu. */
  annee: number;
  annuel: number;
  /** Douzième de l'objectif annuel. */
  mensuel: number;
  /** CA du mois en cours (année N), 0 si inconnu. */
  caMois: number;
  /** CA cumulé de l'année N. */
  caAnnee: number;
  tauxAnnee: number;
  tauxMois: number;
};

/**
 * Objectif retenu : celui de l'année en cours, à défaut celui de la première année suivante (l'objectif de l'année en
 * cours n'est pas toujours déjà saisi) ; jamais une année passée. Nul sans objectif positif.
 */
export function objectifRetenu(objectifs: ObjectifAnnuel[] | undefined, anneeCourante: number): ObjectifAnnuel | null {
  let retenu: ObjectifAnnuel | null = null;
  for (const o of objectifs ?? []) {
    const cible = Number(o.cibleCa);
    if (!Number.isFinite(cible) || cible <= 0 || o.annee < anneeCourante) continue;
    if (o.annee === anneeCourante) return { annee: o.annee, cibleCa: cible };
    if (retenu === null || o.annee < retenu.annee) retenu = { annee: o.annee, cibleCa: cible };
  }
  return retenu;
}

const pct = (ca: number, cible: number) => (cible > 0 ? Math.round((ca / cible) * 100) : 0);

/**
 * Objectif et réalisé d'un client : `courbeN` = CA des 12 mois de l'année N (janvier d'abord), `mois` = mois en cours
 * (1 à 12). Nul quand aucun objectif n'est défini.
 */
export function calculerObjectifClient(args: {
  objectifs: ObjectifAnnuel[] | undefined;
  anneeCourante: number;
  mois: number;
  courbeN: number[];
}): ObjectifClient | null {
  const o = objectifRetenu(args.objectifs, args.anneeCourante);
  if (!o) return null;
  const mensuel = o.cibleCa / 12;
  const caAnnee = args.courbeN.reduce((n, v) => n + (Number(v) || 0), 0);
  const caMois = Number(args.courbeN[args.mois - 1]) || 0;
  return {
    annee: o.annee,
    annuel: o.cibleCa,
    mensuel,
    caMois,
    caAnnee,
    tauxAnnee: pct(caAnnee, o.cibleCa),
    tauxMois: pct(caMois, mensuel),
  };
}
