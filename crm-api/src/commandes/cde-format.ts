/**
 * Format du fichier commande CDE<n°>.txt remis à Minos (ex-CRM : dépôt dans /home/CRMAMIN/).
 * Largeur fixe, 138 caractères par ligne, une ligne par produit, en-tête répété à l'identique, lignes séparées par
 * \r\n sans saut de ligne final.
 */
export interface EnteteCde {
  /** Numéro de commande CRM (idCommandeApk) : chiffres uniquement, 10 maximum. */
  numero: string;
  eanClient: string;
  codeClientAs400: string;
  /** Date de commande, AAAAMMJJ. */
  dateCommande: string;
  /** Référence client libre (nettoyée ici). */
  reference: string | null;
  /** Date de livraison souhaitée, AAAAMMJJ. */
  dateLivraison: string;
}

export interface LigneCde {
  eanProduit: string;
  quantite: number;
}

export const LONGUEUR_LIGNE_CDE = 138;

/** Seuls A-Z a-z 0-9 et l'espace passent ; tronqué à 30. */
export function referenceCde(ref: string | null | undefined): string {
  return (ref ?? '').replace(/[^A-Za-z0-9 ]/g, '').slice(0, 30);
}

export function nomFichierCde(numero: string): string {
  return `CDE${numero.padStart(10, '0')}.txt`;
}

/** Retourne la liste des anomalies (vide = exportable). */
export function verifierCde(e: EnteteCde, lignes: LigneCde[]): string[] {
  const erreurs: string[] = [];
  if (!/^\d{1,10}$/.test(e.numero)) erreurs.push(`numéro de commande non numérique : ${e.numero}`);
  // L'EAN client n'est pas obligatoire (le CRM ne le vérifie pas) : absent, il part en zéros ; présent, il doit être numérique.
  if (e.eanClient !== '' && !/^\d{1,13}$/.test(e.eanClient)) erreurs.push('EAN client invalide');
  if (!e.codeClientAs400 || e.codeClientAs400.length > 13 || /[^\x20-\x7E]/.test(e.codeClientAs400)) {
    erreurs.push('code client AS400 absent ou invalide');
  }
  if (!/^\d{8}$/.test(e.dateCommande) || !/^\d{8}$/.test(e.dateLivraison)) erreurs.push('date invalide');
  if (lignes.length === 0) erreurs.push('aucune ligne');
  lignes.forEach((l, i) => {
    if (!/^\d{1,13}$/.test(l.eanProduit)) erreurs.push(`ligne ${i + 1} : EAN produit absent ou invalide`);
    if (!Number.isInteger(l.quantite) || l.quantite <= 0 || l.quantite * 10 > 999_999_999_999_999) {
      erreurs.push(`ligne ${i + 1} : quantité invalide`);
    }
  });
  return erreurs;
}

export function ligneCde(e: EnteteCde, l: LigneCde): string {
  return (
    'ABC'.padEnd(4) + //                                 1  émetteur
    'ABC' + //                                           2  société
    'LOG' + //                                           3  entrepôt
    (e.eanClient === '' ? '0' : e.eanClient).padStart(13, e.eanClient === '' ? '0' : ' ') + // 4  (absent : 13 zéros, comme l'AS400)
    e.codeClientAs400.padEnd(13) + //                    5
    ' '.repeat(13) + //                                  6  réservé
    e.dateCommande + //                                  7
    e.numero.padStart(15, '0') + //                      8
    referenceCde(e.reference).padEnd(30) + //            9
    e.dateLivraison + //                                 10
    l.eanProduit.padStart(13, ' ') + //                  11
    String(l.quantite * 10).padStart(15, '0') //         12  1 décimale implicite
  );
}

export function contenuCde(e: EnteteCde, lignes: LigneCde[]): string {
  return lignes.map((l) => ligneCde(e, l)).join('\r\n');
}
