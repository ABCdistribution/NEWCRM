// Lien d'itinéraire (carte externe) construit depuis l'adresse d'un client, sans accès réseau.

/** Lien de recherche Google Maps pour l'adresse ; nul si l'adresse est vide. L'adresse est encodée dans la requête. */
export function lienItineraire(adresse: string | null | undefined): string | null {
  const texte = (adresse ?? '').trim();
  if (!texte) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(texte)}`;
}
