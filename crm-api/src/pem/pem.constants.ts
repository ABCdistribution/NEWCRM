import { NiveauClass, StatutPropositionPem } from '@crm/database';

/** Nombre de refus / reports successifs au bout duquel la visite PEM devient obligatoire. */
export const MAX_REPORTS_PEM = 3;

/** Une visite PEM par mois (règle de la direction commerciale, 03/12/2026, pour les classes A++ à C). */
export const FREQUENCE_PEM_MENSUELLE = 4;

/** Une visite PEM tous les deux mois (même règle, pour les classes D à G). */
export const FREQUENCE_PEM_BIMESTRIELLE = 8;

/** Fréquence (en semaines) d'un magasin sans classe : celle d'une classe A à C. */
export const FREQUENCE_PEM_DEFAUT = FREQUENCE_PEM_MENSUELLE;

/**
 * Fréquence par défaut (semaines) de chaque classe tant qu'aucune ligne n'existe dans `frequences_pem_classes` (la
 * migration `frequences_pem_regle_commerce` y pose ces mêmes valeurs). Une valeur paramétrée par un administrateur
 * prime toujours.
 */
export const FREQUENCE_PEM_PAR_CLASSE: Record<NiveauClass, number> = {
  A_PLUS_PLUS: FREQUENCE_PEM_MENSUELLE,
  A_PLUS: FREQUENCE_PEM_MENSUELLE,
  A: FREQUENCE_PEM_MENSUELLE,
  B: FREQUENCE_PEM_MENSUELLE,
  C: FREQUENCE_PEM_MENSUELLE,
  D: FREQUENCE_PEM_BIMESTRIELLE,
  E: FREQUENCE_PEM_BIMESTRIELLE,
  F: FREQUENCE_PEM_BIMESTRIELLE,
  G: FREQUENCE_PEM_BIMESTRIELLE,
};

/** Fréquence (semaines) par défaut d'une classe sans ligne de configuration (ou d'un magasin sans classe). */
export const frequencePemParDefaut = (classe: NiveauClass | null | undefined): number =>
  (classe ? FREQUENCE_PEM_PAR_CLASSE[classe] : undefined) ?? FREQUENCE_PEM_DEFAUT;

/** Une proposition est ouverte tant qu'elle n'est ni réalisée ni annulée. */
export const STATUTS_PEM_OUVERTS: StatutPropositionPem[] = [StatutPropositionPem.PROPOSEE, StatutPropositionPem.ACCEPTEE];

/** Horizon de programmation : une proposition est créée quand l'échéance tombe dans les 7 jours (ou est dépassée). */
export const HORIZON_PROGRAMMATION_JOURS = 7;

/** Fenêtre dans laquelle le promoteur peut choisir la date d'acceptation ou de report. */
export const FENETRE_DATE_PEM_JOURS = 14;

/** Report sans date explicite : dans 7 jours (ramené au prochain jour ouvré). */
export const DELAI_REPORT_DEFAUT_JOURS = 7;

/**
 * Une proposition ACCEPTÉE dont la date est dépassée de plus de ce nombre de jours sans visite réalisée passe en
 * ANNULEE (statut terminal) lors du job nocturne : sinon elle resterait « ouverte » à jamais et empêcherait la
 * proposition suivante du magasin (une seule proposition ouverte par magasin).
 */
export const DELAI_EXPIRATION_ACCEPTEE_JOURS = 14;

/** Heure (Paris) à partir de laquelle le job quotidien de programmation s'exécute (nuit). */
export const HEURE_JOB_PEM = 3;

/** Réponse 409 quand on tente de reporter une visite PEM devenue obligatoire. */
export const MESSAGE_OBLIGATOIRE = 'Cette visite PEM est obligatoire : elle ne peut plus être reportée';
