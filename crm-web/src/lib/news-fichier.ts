/**
 * Fichier joint à une news (photo ou PDF) : types et plafond acceptés, contrôle côté serveur, adresse de la route
 * qui le sert. Module sans dépendance, importable côté client comme côté serveur.
 */

/** Plafond de l'API (10 Mo). La limite des Server Actions (`next.config.ts`) est un peu au-dessus. */
export const FICHIER_NEWS_TAILLE_MAX = 10 * 1024 * 1024;

export const TYPES_IMAGE_NEWS: readonly string[] = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
export const TYPE_PDF_NEWS = 'application/pdf';
export const TYPES_FICHIER_NEWS: readonly string[] = [...TYPES_IMAGE_NEWS, TYPE_PDF_NEWS];

/** Valeur de l'attribut `accept` du champ fichier. */
export const ACCEPT_FICHIER_NEWS = TYPES_FICHIER_NEWS.join(',');

export type FichierNews = { nom: string; mime: string; taille: number };

export const estImageNews = (f: FichierNews | null | undefined): boolean => !!f && TYPES_IMAGE_NEWS.includes(f.mime);
export const estPdfNews = (f: FichierNews | null | undefined): boolean => !!f && f.mime === TYPE_PDF_NEWS;

/** « 850 o », « 12 Ko », « 2,4 Mo ». */
export function tailleLisible(octets: number): string {
  if (octets >= 1024 * 1024) return `${(octets / 1024 / 1024).toFixed(1).replace('.', ',')} Mo`;
  if (octets >= 1024) return `${Math.round(octets / 1024)} Ko`;
  return `${octets} o`;
}

/** Message d'erreur français si le fichier est refusé (vide, trop lourd, type non accepté), sinon null. */
export function erreurFichierNews(fichier: { size: number; type: string }): string | null {
  if (fichier.size === 0) return 'Le fichier est vide.';
  if (fichier.size > FICHIER_NEWS_TAILLE_MAX) return 'Fichier trop volumineux (10 Mo maximum).';
  if (!TYPES_FICHIER_NEWS.includes(fichier.type.toLowerCase())) {
    return 'Type de fichier non accepté : choisissez une image (JPEG, PNG, WebP, GIF) ou un PDF.';
  }
  return null;
}

/**
 * Adresse (relative, servie par `src/app/news-fichier/[id]/route.ts`) du fichier d'une news. `version` change
 * quand le fichier change, pour que le navigateur ne garde pas l'ancien en cache.
 */
export function urlFichierNews(id: string, version: string): string {
  return `/news-fichier/${encodeURIComponent(id)}?v=${encodeURIComponent(version)}`;
}
