import { OrdreLogistique } from './logistique.types';

/** État persistant de la synchronisation (une seule ligne). */
export interface EtatSynchro {
  checkpoint: string | null;
  derniereSynchroOkAt: Date | null;
  dernierSnapshotAt: Date | null;
  fluxLus: string | null;
  derniereTentativeAt: Date | null;
  publishedAt: Date | null;
  stale: boolean;
  derniereErreur: string | null;
  derniereErreurAt: Date | null;
  erreursConsecutives: number;
  prochaineTentativeApres: Date | null;
  verrouJusqua: Date | null;
}

export interface ClotureSynchro {
  now: Date;
  /** Checkpoint à retenir ; null = conserver l'actuel. */
  checkpoint: string | null;
  publishedAt: Date | null;
  stale: boolean;
  /** Lecture complète terminée : flux lus (enregistrés pour détecter un changement de configuration). */
  fluxLus?: string;
}

export interface ReconciliationSynchro {
  snapshotId: string;
  now: Date;
  /** Flux configurés dont la lecture est revenue vide : leurs OL ne sont pas réconciliés (réponse jugée anormale). */
  fluxEpargnes: string[];
}

/**
 * Accès aux données de la synchro. Classe abstraite : sert de jeton d'injection et permet une implémentation en mémoire
 * pour les tests. L'implémentation réelle est `LogistiqueDepotPrisma`.
 */
export abstract class LogistiqueDepot {
  abstract lireEtat(): Promise<EtatSynchro>;
  /** Prend le verrou d'exécution (bail) ; false si une autre exécution le détient encore. Atomique. */
  abstract prendreVerrou(now: Date, jusqua: Date): Promise<boolean>;
  abstract prolongerVerrou(jusqua: Date): Promise<void>;
  abstract libererVerrou(): Promise<void>;
  abstract noterTentative(now: Date): Promise<void>;
  /**
   * Enregistre (crée ou remplace) les OL, avec leurs liens commande / client. Idempotent : rejouer une page n'a aucun
   * effet. Un OL hors périmètre qui réapparaît y rentre à nouveau. `snapshotId` marque les OL vus pour la réconciliation.
   */
  abstract enregistrerOrdres(ordres: OrdreLogistique[], options: { now: Date; snapshotId?: string }): Promise<void>;
  /** Marque hors périmètre les OL connus (jamais de suppression physique). Renvoie le nombre d'OL effectivement retirés. */
  abstract retirerOrdres(ols: string[], now: Date): Promise<number>;
  /** Marque hors périmètre les OL dans le périmètre que l'instantané en cours n'a pas vus. Renvoie leur nombre. */
  abstract reconcilier(r: ReconciliationSynchro): Promise<number>;
  /** Retient un checkpoint (seulement après traitement durable de ce qu'il couvre). */
  abstract poserCheckpoint(checkpoint: string): Promise<void>;
  /** Clôture une synchro réussie (aucune erreur, prochaine tentative libre). */
  abstract cloturer(cloture: ClotureSynchro): Promise<void>;
  /** Efface le checkpoint (410, curseur invalide, configuration changée) : repart d'une lecture complète. */
  abstract oublierCheckpoint(): Promise<void>;
  abstract enregistrerEchec(arg: { now: Date; message: string; prochaineTentativeApres: Date | null }): Promise<void>;
  /** Réessaie le rattachement commande / client des OL qui n'en ont pas (lot borné). Renvoie le nombre d'OL reliés. */
  abstract relierOrphelins(now: Date): Promise<number>;
}
