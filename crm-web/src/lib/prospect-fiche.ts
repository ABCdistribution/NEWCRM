import { FUSEAU } from './planning-dates';

const JOUR = new Intl.DateTimeFormat('fr-FR', { timeZone: FUSEAU, day: '2-digit', month: '2-digit', year: 'numeric' });
const NOMBRE = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });

/** Types MIME affichés en vignette sur la fiche prospect (photos prises sur le terrain). */
const MIME_IMAGES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export function estImageAffichable(mime: string | null | undefined): boolean {
  return MIME_IMAGES.has((mime ?? '').split(';')[0].trim().toLowerCase());
}

/** Le prospect porte-t-il au moins une photo (pièce jointe image) pouvant servir de contrat signé ? */
export function aPhotoContrat(pieces: ReadonlyArray<{ mime: string | null | undefined }> | null | undefined): boolean {
  return (pieces ?? []).some((pj) => estImageAffichable(pj.mime));
}

/** Date au format jj/mm/aaaa (fuseau de l'application), chaîne vide si absente ou invalide. */
export function dateJour(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : JOUR.format(d);
}

export type DnConcurrenceAffichage = { valeur: string; date: string; par: string };

/** Contenu de la carte « DN concurrence », ou null quand la valeur est absente (rien à afficher). */
export function dnConcurrenceAffichage(p: {
  dnConcurrence?: number | null;
  dnConcurrenceLe?: string | null;
  dnConcurrencePar?: { displayName: string } | null;
}): DnConcurrenceAffichage | null {
  const v = p.dnConcurrence;
  if (v == null || !Number.isFinite(v)) return null;
  return {
    valeur: NOMBRE.format(v),
    date: dateJour(p.dnConcurrenceLe),
    par: p.dnConcurrencePar?.displayName?.trim() ?? '',
  };
}
