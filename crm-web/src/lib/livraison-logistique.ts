import type { GroupeLivraison, LivraisonLogistiqueResume } from './api';

/** Libellé français et couleurs (sémantiques de statut) de chaque groupe de suivi logistique. */
export const GROUPES_LIVRAISON: Record<GroupeLivraison, { label: string; classes: string }> = {
  DELIVERED: { label: 'Livrée', classes: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' },
  IN_TRANSIT: { label: 'En transit', classes: 'bg-sky-500/10 text-sky-700 dark:text-sky-400' },
  LATE: { label: 'En retard', classes: 'bg-red-500/10 text-red-600 dark:text-red-400' },
  ANOMALY: { label: 'Anomalie', classes: 'bg-red-500/10 text-red-600 dark:text-red-400' },
  DISPUTE: { label: 'Litige', classes: 'bg-red-500/10 text-red-600 dark:text-red-400' },
  RETURNED: { label: 'Retournée', classes: 'bg-amber-500/10 text-amber-700 dark:text-amber-400' },
  CANCELLED: { label: 'Annulée', classes: 'bg-neutral-500/10 text-neutral-500 dark:text-neutral-300' },
  NOT_SHIPPED: { label: 'En préparation', classes: 'bg-neutral-500/10 text-neutral-500 dark:text-neutral-300' },
  UNKNOWN: { label: 'En cours', classes: 'bg-sky-500/10 text-sky-700 dark:text-sky-400' },
};

/** Groupe inconnu de ce front : repli sur « En cours ». */
export function groupeLivraison(groupe: string): { label: string; classes: string } {
  return GROUPES_LIVRAISON[groupe as GroupeLivraison] ?? GROUPES_LIVRAISON.UNKNOWN;
}

/** Libellé de la pastille : « En transit · partielle » quand une partie seulement est livrée. */
export function libelleLivraison(l: Pick<LivraisonLogistiqueResume, 'groupe' | 'partielle'>): string {
  const base = groupeLivraison(l.groupe).label;
  return l.partielle ? `${base} · partielle` : base;
}

/** « jj/mm » d'une date ISO (AAAA-MM-JJ, avec ou sans heure) ; null si illisible. Pas de conversion de fuseau. */
export function jourMois(iso: string | null | undefined): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
  return m ? `${m[3]}/${m[2]}` : null;
}

/** « jj/mm/aaaa » d'une date ISO ; null si illisible. */
export function jourMoisAnnee(iso: string | null | undefined): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : null;
}

/** Ligne de détail sous la pastille : transporteur, « Livrée le jj/mm » ou « Prévue le jj/mm », « 2/5 colis ». */
export function detailLivraison(
  l: Pick<LivraisonLogistiqueResume, 'transporteur' | 'dateLivraison' | 'datePrevue' | 'colisLivres' | 'colisTotal'>,
): string {
  const parts: string[] = [];
  if (l.transporteur) parts.push(l.transporteur);
  const livree = jourMois(l.dateLivraison);
  const prevue = jourMois(l.datePrevue);
  if (livree) parts.push(`Livrée le ${livree}`);
  else if (prevue) parts.push(`Prévue le ${prevue}`);
  if (l.colisTotal != null && l.colisTotal > 0) parts.push(`${l.colisLivres ?? 0}/${l.colisTotal} colis`);
  return parts.join(' · ');
}
