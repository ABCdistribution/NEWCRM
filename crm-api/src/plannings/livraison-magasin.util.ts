import type { GroupeStatut } from '../logistique/logistique.types';

/** État montré à celui qui planifie : la dernière commande du magasin est-elle arrivée ? */
export type EtatLivraisonMagasin = { etat: 'LIVRE' | 'PAS_LIVRE' | 'PROBLEME'; datePrevue: string | null };

/** Sans suivi, une commande aussi récente est tenue pour pas encore livrée ; au-delà, on ne sait pas. */
export const JOURS_SANS_SUIVI = 10;

export function etatLivraisonMagasin(
  dateCommande: Date | null,
  livraison: { groupe: GroupeStatut; datePrevue: string | null } | undefined,
  maintenant: Date = new Date(),
): EtatLivraisonMagasin | null {
  if (!livraison) {
    if (!dateCommande || maintenant.getTime() - dateCommande.getTime() >= JOURS_SANS_SUIVI * 86_400_000) return null;
    return { etat: 'PAS_LIVRE', datePrevue: null };
  }
  switch (livraison.groupe) {
    case 'DELIVERED':
      return { etat: 'LIVRE', datePrevue: null };
    case 'LATE':
    case 'ANOMALY':
    case 'DISPUTE':
    case 'RETURNED':
      return { etat: 'PROBLEME', datePrevue: livraison.datePrevue };
    case 'CANCELLED':
      return null;
    default:
      return { etat: 'PAS_LIVRE', datePrevue: livraison.datePrevue };
  }
}
