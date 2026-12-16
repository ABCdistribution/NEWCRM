// Onglets de la fiche client (`?onglet=`), sans accès base ni React : liste, onglet par défaut et validation.

export type OngletClient = 'apercu' | 'visites' | 'commandes' | 'performances' | 'informations';

export const ONGLETS_CLIENT: readonly { id: OngletClient; label: string }[] = [
  { id: 'apercu', label: "Vue d'ensemble" },
  { id: 'visites', label: 'Visites' },
  { id: 'commandes', label: 'Commandes' },
  { id: 'performances', label: 'Performances' },
  { id: 'informations', label: 'Informations' },
];

export const ONGLET_CLIENT_PAR_DEFAUT: OngletClient = 'apercu';

/**
 * Onglets proposés : Visites, Commandes et Performances reposent sur l'historique (CA, commandes, visites) que l'API
 * refuse au marketing ; ces rôles n'ont que la vue d'ensemble et les informations.
 */
export function ongletsClientDisponibles(voitCommandesVisites: boolean): readonly { id: OngletClient; label: string }[] {
  return voitCommandesVisites
    ? ONGLETS_CLIENT
    : ONGLETS_CLIENT.filter((o) => o.id === 'apercu' || o.id === 'informations');
}

/** Valide `?onglet=` : valeur absente, répétée, inconnue ou non disponible pour le rôle = onglet par défaut. */
export function parseOngletClient(valeur: unknown, voitCommandesVisites: boolean): OngletClient {
  const trouve = ongletsClientDisponibles(voitCommandesVisites).find((o) => o.id === valeur);
  return trouve ? trouve.id : ONGLET_CLIENT_PAR_DEFAUT;
}

/** Libellé d'un onglet avec son compteur (« Visites (10) ») ; les autres onglets gardent leur libellé. */
export function libelleOngletClient(
  onglet: { id: OngletClient; label: string },
  compteurs: { visites: number; commandes: number } | null,
): string {
  if (!compteurs) return onglet.label;
  if (onglet.id === 'visites') return `${onglet.label} (${compteurs.visites})`;
  if (onglet.id === 'commandes') return `${onglet.label} (${compteurs.commandes})`;
  return onglet.label;
}
