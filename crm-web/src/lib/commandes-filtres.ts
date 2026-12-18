/** Filtres de la liste unifiée des commandes (CRM = saisies sur l'appli, EDI = ERP), portés par l'URL. */

export type SourceCommande = 'CRM' | 'EDI';

export const SOURCES_COMMANDE: readonly { id: SourceCommande; label: string }[] = [
  { id: 'CRM', label: 'CRM' },
  { id: 'EDI', label: 'EDI' },
];

/** Valide `?source=` (undefined = toutes les sources). */
export function parseSource(valeur: unknown): SourceCommande | undefined {
  return valeur === 'CRM' || valeur === 'EDI' ? valeur : undefined;
}

/** Statut d'une commande saisie sur l'appli : brouillon jamais transmis à l'ERP, ou confirmée. */
export type StatutCommandeApk = 'EN_ATTENTE' | 'VALIDEE';

export const STATUTS_COMMANDE_APK: readonly { id: StatutCommandeApk; label: string }[] = [
  { id: 'EN_ATTENTE', label: 'En attente' },
  { id: 'VALIDEE', label: 'Confirmée' },
];

/** Valide `?statut=` (undefined si absent ou invalide). */
export function parseStatutApk(valeur: unknown): StatutCommandeApk | undefined {
  return valeur === 'EN_ATTENTE' || valeur === 'VALIDEE' ? valeur : undefined;
}

export function libelleStatutApk(statut: StatutCommandeApk): string {
  return statut === 'EN_ATTENTE' ? 'En attente' : 'Confirmée';
}

/** Adresse de la page de détail d'une ligne (id déjà validé par l'API ; encodé par prudence). */
export function lienDetailCommande(l: { detailType: 'apk' | 'erp'; detailId: string }): string {
  const id = encodeURIComponent(l.detailId);
  return l.detailType === 'apk' ? `/commandes/apk/${id}` : `/commandes/${id}`;
}
