import type { VisiteDetail } from './api';

/** Libellé de chaque étape du parcours de visite (clés de `VisiteStep.etape`), dans l'ordre du parcours. */
export const ETAPES_VISITE: { cle: string; libelle: string }[] = [
  { cle: 'debut', libelle: 'Début de visite' },
  { cle: 'arrivee', libelle: "Photo d'arrivée sur site" },
  { cle: 'rayonArrivee', libelle: 'Photo du rayon' },
  { cle: 'colis', libelle: 'Commande à mettre en rayon' },
  { cle: 'dn', libelle: 'Vérification DN' },
  { cle: 'indispensables', libelle: 'Produits indispensables' },
  { cle: 'articlesPem', libelle: 'Articles PEM' },
  { cle: 'commande', libelle: 'Commande liée à la visite' },
  { cle: 'questionnaire', libelle: 'Questionnaire de fin de visite' },
  { cle: 'op', libelle: 'Opérations promotionnelles' },
  { cle: 'rayonFin', libelle: 'Photo du rayon de fin de visite' },
];

export function libelleEtape(cle: string | null): string {
  return ETAPES_VISITE.find((e) => e.cle === cle)?.libelle ?? cle ?? '—';
}

/** Photos regroupées par étape, dans l'ordre du parcours ; les photos sans étape (anciennes) à la fin. */
export function photosParEtape(photos: VisiteDetail['photos']): { etape: string | null; libelle: string; photos: VisiteDetail['photos'] }[] {
  const groupes: { etape: string | null; libelle: string; photos: VisiteDetail['photos'] }[] = [];
  for (const { cle, libelle } of ETAPES_VISITE) {
    const delEtape = photos.filter((p) => p.etape === cle);
    if (delEtape.length > 0) groupes.push({ etape: cle, libelle, photos: delEtape });
  }
  const sansEtape = photos.filter((p) => !p.etape || !ETAPES_VISITE.some((e) => e.cle === p.etape));
  if (sansEtape.length > 0) groupes.push({ etape: null, libelle: 'Autres photos', photos: sansEtape });
  return groupes;
}

/** Étapes réalisées, dans l'ordre du parcours (les étapes hors parcours connu sont écartées). */
export function etapesRealisees(steps: VisiteDetail['steps']): { cle: string; libelle: string; horodatage: string | null }[] {
  return ETAPES_VISITE.flatMap(({ cle, libelle }) => {
    const s = steps.find((x) => x.etape === cle);
    return s ? [{ cle, libelle, horodatage: s.horodatage }] : [];
  });
}

/** « 14:32 » d'un horodatage ISO, ou null s'il manque. */
export function heure(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

/** Réponse du questionnaire lisible : cases à cocher en Oui / Non, note en « n/5 ». */
export function reponseLisible(r: { type: string; valeur: string }): string {
  if (r.type === 'CASE_A_COCHER') return ['true', '1', 'oui', 'Oui'].includes(r.valeur) ? 'Oui' : 'Non';
  if (r.type === 'NOTE_1_5') return `${r.valeur}/5`;
  if (r.type === 'CHOIX_MULTIPLE') return choixLisibles(r.valeur);
  return r.valeur;
}

/** Choix cochés (« Rupture, Prix ») d'une valeur JSON de tableau ; « — » si vide, valeur brute si illisible. */
export function choixLisibles(valeur: string): string {
  if (!valeur || !valeur.trim()) return '—';
  try {
    const v: unknown = JSON.parse(valeur);
    if (Array.isArray(v)) {
      const choix = v.filter((x): x is string => typeof x === 'string' && x.trim() !== '').map((x) => x.trim());
      return choix.length > 0 ? choix.join(', ') : '—';
    }
  } catch {
    /* valeur non JSON : affichée telle quelle */
  }
  return valeur;
}
