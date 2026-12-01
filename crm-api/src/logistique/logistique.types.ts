/** Flux de l'API DeliveryFlow que le CRM sait lire. Le flux « web » n'est jamais lu ni stocké. */
export const FLUX_LISIBLES = ['messaging', 'chartering'] as const;
export type FluxLogistique = (typeof FLUX_LISIBLES)[number];

/** Groupes de statut (liste fermée de l'API) : c'est eux, jamais le libellé, qui portent la logique. */
export const GROUPES_STATUT = [
  'DELIVERED',
  'IN_TRANSIT',
  'LATE',
  'ANOMALY',
  'DISPUTE',
  'RETURNED',
  'CANCELLED',
  'NOT_SHIPPED',
  'UNKNOWN',
] as const;
export type GroupeStatut = (typeof GROUPES_STATUT)[number];

/**
 * Livraison (OL) normalisée : textes nettoyés, dates en jour calendaire (Date UTC à minuit), null si absent.
 * `deliveredCustomer`, `deliveryCity` et `postalCode` ne sont volontairement jamais lus.
 */
export interface OrdreLogistique {
  ol: string; // olNumber, chaîne (zéros initiaux)
  flow: string;
  commercialType: string | null;
  commandeInitiale: string | null;
  numeroErp: string | null;
  codeClient: string | null;
  referenceClient: string | null;
  statut: string | null;
  groupeStatut: GroupeStatut;
  transporteur: string | null;
  dateExpedition: Date | null;
  dateLivraisonPrevue: Date | null;
  dateRendezVous: Date | null;
  dateLivraison: Date | null;
  nbColis: number | null;
  nbPalettes: number | null;
  poids: number | null;
  colisLivres: number | null;
  colisTotal: number | null;
  retardJoursOuvres: number | null;
}

/** Statut global de l'API (`GET /status`). */
export interface StatutApi {
  checkpoint: string | null;
  publishedAt: Date | null;
  stale: boolean;
  staleFlows: string[];
}

/** Page de `GET /orders`. */
export interface PageCommandes {
  checkpoint: string | null;
  publishedAt: Date | null;
  ordres: OrdreLogistique[];
  /** Éléments illisibles écartés (olNumber absent ou invalide). */
  invalides: number;
  nextCursor: string | null;
}

export type ChangementLogistique =
  | { operation: 'upsert'; ol: string; ordre: OrdreLogistique }
  | { operation: 'remove'; ol: string };

/** Page de `GET /changes`. */
export interface PageChangements {
  checkpoint: string | null;
  hasMore: boolean;
  changements: ChangementLogistique[];
  invalides: number;
}

/** Client de l'API DeliveryFlow (GET uniquement). Remplaçable par un faux client dans les tests. */
export interface DeliveryFlowClient {
  statut(): Promise<StatutApi>;
  /** Page d'un instantané : première page (flux + limite) ou suivante (avec `cursor`). */
  pageCommandes(arg: { flow: string; cursor?: string; limit?: number }): Promise<PageCommandes>;
  /** Modifications depuis un checkpoint. */
  pageChangements(arg: { since: string; limit?: number }): Promise<PageChangements>;
}

export const DELIVERYFLOW_CLIENT = 'DELIVERYFLOW_CLIENT';

/** Famille d'erreur renvoyée par l'API, qui pilote la réaction de la synchro. */
export type TypeErreurApi =
  | 'RESYNC' // 410 : checkpoint expiré (journal gardé 30 jours), lecture complète à refaire
  | 'CURSEUR_INVALIDE' // 400 sur un curseur : lecture complète à reprendre
  | 'AUTH' // 401 : jeton absent ou invalide, ne pas boucler
  | 'ACCES' // 403 : filtre IP du reverse proxy, erreur de configuration, ne pas boucler
  | 'LIMITE' // 429 : respecter Retry-After
  | 'INDISPONIBLE' // 503, 5xx, 404, réseau, délai, réponse illisible
  | 'REQUETE'; // autres 4xx : requête à corriger

export class ErreurDeliveryFlow extends Error {
  constructor(
    readonly type: TypeErreurApi,
    message: string,
    readonly statut: number | null = null,
    /** Délai demandé par Retry-After (429), en millisecondes. */
    readonly retryApresMs: number | null = null,
  ) {
    super(message);
    this.name = 'ErreurDeliveryFlow';
  }
}
