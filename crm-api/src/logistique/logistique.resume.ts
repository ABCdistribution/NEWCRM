import { GroupeStatut } from './logistique.types';

/** Entrée de `resumerLivraisons` : une livraison (OL) dans le périmètre de l'API, déjà rattachée à une commande. */
export interface LivraisonResumable {
  statut: string | null;
  groupeStatut: string;
  transporteur: string | null;
  datePrevue: Date | string | null;
  dateLivraison: Date | string | null;
  colisLivres: number | null;
  colisTotal: number | null;
  /** `parcels` de l'API : repli du total quand le détail DPD est absent. */
  nbColis?: number | null;
}

export interface ResumeLivraison {
  /** Libellé DeliveryFlow du statut le plus parlant (liste ouverte : à afficher tel quel). */
  statut: string;
  groupe: GroupeStatut;
  transporteur: string | null;
  /** AAAA-MM-JJ, la plus tardive des dates prévues. */
  datePrevue: string | null;
  /** AAAA-MM-JJ, la plus tardive, seulement si toutes les livraisons sont livrées. */
  dateLivraison: string | null;
  colisLivres: number | null;
  colisTotal: number | null;
  nbOl: number;
  /** Une partie des livraisons est livrée, le reste non. */
  partielle: boolean;
}

/** Rang de priorité d'un groupe non livré (0 = le plus prioritaire). UNKNOWN est traité comme « en cours ». */
const RANG: Record<string, number> = {
  ANOMALY: 0,
  DISPUTE: 1,
  LATE: 2,
  RETURNED: 3,
  IN_TRANSIT: 4,
  UNKNOWN: 4,
  NOT_SHIPPED: 5,
};

const LIBELLE_PAR_DEFAUT: Record<GroupeStatut, string> = {
  DELIVERED: 'Livrée',
  IN_TRANSIT: 'En transit',
  LATE: 'En retard',
  ANOMALY: 'Anomalie',
  DISPUTE: 'Litige',
  RETURNED: 'Retournée',
  CANCELLED: 'Annulée',
  NOT_SHIPPED: 'Non expédiée',
  UNKNOWN: 'Statut inconnu',
};

const GROUPES = new Set<string>(Object.keys(LIBELLE_PAR_DEFAUT));
const groupeValide = (g: string): GroupeStatut => (GROUPES.has(g) ? (g as GroupeStatut) : 'UNKNOWN');
const rang = (g: string) => RANG[groupeValide(g)] ?? RANG.UNKNOWN;

/** Jour AAAA-MM-JJ d'une Date (UTC : les colonnes DATE sont lues à minuit UTC) ou d'une chaîne ISO. */
export function jourTexte(v: Date | string | null | undefined): string | null {
  if (!v) return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null;
}

const plusTardive = (jours: (string | null)[]): string | null =>
  jours.reduce<string | null>((max, j) => (j && (!max || j > max) ? j : max), null);

const somme = (valeurs: (number | null)[]): number | null => {
  const v = valeurs.filter((x): x is number => x !== null && Number.isFinite(x));
  return v.length ? v.reduce((a, b) => a + b, 0) : null;
};

/**
 * Résumé de livraison d'une commande à partir de ses OL (hors périmètre exclus par l'appelant). Fonction pure.
 *  - priorité quand plusieurs OL non livrés : ANOMALY > DISPUTE > LATE > RETURNED > IN_TRANSIT = UNKNOWN > NOT_SHIPPED ;
 *  - tous livrés : DELIVERED ; livrés et non livrés mélangés : groupe de l'OL non livré le plus prioritaire, `partielle` ;
 *  - CANCELLED seulement si tous les OL sont annulés (sinon les OL annulés sont ignorés) ;
 *  - aucune OL : null.
 */
export function resumerLivraisons(ols: LivraisonResumable[]): ResumeLivraison | null {
  if (ols.length === 0) return null;

  const actifs = ols.filter((o) => groupeValide(o.groupeStatut) !== 'CANCELLED');
  const base = actifs.length > 0 ? actifs : ols;
  const livrees = actifs.filter((o) => groupeValide(o.groupeStatut) === 'DELIVERED');
  const enCours = actifs.filter((o) => groupeValide(o.groupeStatut) !== 'DELIVERED');

  let groupe: GroupeStatut;
  let representante: LivraisonResumable;
  let partielle = false;
  if (actifs.length === 0) {
    groupe = 'CANCELLED';
    representante = ols[0];
  } else if (enCours.length === 0) {
    groupe = 'DELIVERED';
    representante = livrees.reduce((a, b) => ((jourTexte(b.dateLivraison) ?? '') > (jourTexte(a.dateLivraison) ?? '') ? b : a));
  } else {
    // Départage stable : à rang égal, IN_TRANSIT l'emporte sur UNKNOWN (plus informatif), puis ordre d'arrivée.
    representante = enCours.reduce((a, b) => {
      const d = rang(b.groupeStatut) - rang(a.groupeStatut);
      if (d < 0) return b;
      if (d === 0 && groupeValide(a.groupeStatut) === 'UNKNOWN' && groupeValide(b.groupeStatut) !== 'UNKNOWN') return b;
      return a;
    });
    groupe = groupeValide(representante.groupeStatut);
    partielle = livrees.length > 0;
  }

  const colisTotal = somme(base.map((o) => o.colisTotal ?? o.nbColis ?? null));
  return {
    statut: representante.statut?.trim() || LIBELLE_PAR_DEFAUT[groupe],
    groupe,
    transporteur: representante.transporteur ?? base.find((o) => o.transporteur)?.transporteur ?? null,
    datePrevue: plusTardive(base.map((o) => jourTexte(o.datePrevue))),
    dateLivraison: groupe === 'DELIVERED' ? plusTardive(base.map((o) => jourTexte(o.dateLivraison))) : null,
    colisLivres: somme(base.map((o) => o.colisLivres)),
    colisTotal,
    nbOl: ols.length,
    partielle,
  };
}

/** Ordre d'affichage du détail : anomalies d'abord, livrées puis annulées en dernier ; à égalité par numéro d'OL. */
export function rangAffichage(groupe: string): number {
  const g = groupeValide(groupe);
  if (g === 'DELIVERED') return 10;
  if (g === 'CANCELLED') return 11;
  return rang(g);
}
