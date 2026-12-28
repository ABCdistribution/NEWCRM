/** Code couleur des visites du planning, commun à « Mon planning » (promoteur) et au planning de l'équipe. */
export type StatutVisite = 'prevue' | 'faite' | 'manquee' | 'autre';

export function statutVisite(v: { fait: boolean; faiteParVisite?: boolean; faitParAutre?: boolean }, jour: string, aujourdhui: string): StatutVisite {
  if (v.fait || v.faiteParVisite) return 'faite';
  if (v.faitParAutre) return 'autre';
  return jour < aujourdhui ? 'manquee' : 'prevue';
}

export const LIBELLE_VISITE: Record<StatutVisite, string> = {
  prevue: 'Visite planifiée',
  faite: 'Visite effectuée',
  manquee: 'Visite non effectuée',
  autre: 'Effectuée par un autre promoteur',
};

/** Couleurs sémantiques : violet, vert, rouge, turquoise. */
export const CARTE_VISITE: Record<StatutVisite, string> = {
  prevue: 'border-violet-500 bg-violet-50 dark:bg-violet-950/30',
  faite: 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30',
  manquee: 'border-red-500 bg-red-50 dark:bg-red-950/30',
  autre: 'border-cyan-400 bg-cyan-50 dark:bg-cyan-950/30',
};

export const PUCE_VISITE: Record<StatutVisite, string> = {
  prevue: 'bg-violet-500',
  faite: 'bg-emerald-500',
  manquee: 'bg-red-500',
  autre: 'bg-cyan-400',
};

export const STATUTS_VISITE: readonly StatutVisite[] = ['prevue', 'faite', 'manquee', 'autre'];
