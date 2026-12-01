import { PrismaService } from '../prisma/prisma.service';

export interface LiensResolus {
  clientId: string | null;
  commandeId: string | null;
}

type BaseLiaison = Pick<PrismaService, 'commande'>;

/**
 * RÈGLE DE LIAISON (le seul endroit à modifier si elle change) :
 *  - Commande : `erpOrderNumber` DeliveryFlow (9 caractères avec zéros initiaux, ex. « 001464842 ») = `Commande.numero`.
 *    L'import AS400 conserve ces zéros (NUCMDC, colonnes 1 à 9, simplement rogné) : comparaison exacte, aucune tolérance.
 *  - Client : celui de la commande (`Commande.clientId`).
 * Aucun lien trouvé n'est pas une erreur : l'OL est stocké quand même, avec des liens à null (nouvelle tentative plus
 * tard). L'affichage des livraisons d'une commande passe par `numeroErp` : il ne dépend pas de ces liens.
 */
export async function resoudreLiensLot(
  db: BaseLiaison,
  ordres: { ol: string; numeroErp: string | null }[],
): Promise<Map<string, LiensResolus>> {
  const resultat = new Map<string, LiensResolus>();
  const numeros = [...new Set(ordres.map((o) => o.numeroErp).filter((n): n is string => !!n))];
  const commandes = numeros.length
    ? await db.commande.findMany({ where: { numero: { in: numeros } }, select: { id: true, numero: true, clientId: true } })
    : [];
  const parNumero = new Map(commandes.map((c) => [c.numero, c]));
  for (const o of ordres) {
    const c = o.numeroErp ? parNumero.get(o.numeroErp) : undefined;
    resultat.set(o.ol, { commandeId: c?.id ?? null, clientId: c?.clientId ?? null });
  }
  return resultat;
}
