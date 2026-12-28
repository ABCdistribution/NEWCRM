import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { filtreClientsDuPerimetre } from '../common/perimetre-clients.util';
import { PrismaService } from '../prisma/prisma.service';
import { ConfigLogistique, LOGISTIQUE_CONFIG } from './logistique.config';
import type { GroupeStatut } from './logistique.types';
import { jourTexte, LivraisonResumable, rangAffichage, resumerLivraisons, ResumeLivraison } from './logistique.resume';

/** Appelant tel que posé par JwtAuthGuard. */
type Appelant = { id: string; role: string; idRepr: string | null; regionId?: string | null };

const ID_SYNCHRO = 'deliveryflow';
/** Au-delà, la projection DeliveryFlow est considérée périmée même si l'API ne l'a pas signalé (synchro en panne). */
const PEREMPTION_MS = 60 * 60_000;
/** Nombre maximal de livraisons détaillées dans la réponse d'une commande. */
const MAX_DETAIL = 50;

export interface Fraicheur {
  publishedAt: string | null;
  stale: boolean;
}

/** Résumé de livraison d'une commande, tel que renvoyé dans le champ `livraison` des routes commandes. */
export type LivraisonCommande = ResumeLivraison & { fraicheur: Fraicheur };

export interface DetailLivraison {
  olNumber: string;
  flow: string;
  statut: string | null;
  groupe: string;
  transporteur: string | null;
  dateExpedition: string | null;
  datePrevue: string | null;
  dateLivraison: string | null;
  dateRendezVous: string | null;
  colisLivres: number | null;
  colisTotal: number | null;
  retardJoursOuvres: number | null;
}

const SELECT_OL = {
  ol: true,
  flow: true,
  numeroErp: true,
  statut: true,
  groupeStatut: true,
  transporteur: true,
  dateExpedition: true,
  dateLivraisonPrevue: true,
  dateRendezVous: true,
  dateLivraison: true,
  nbColis: true,
  colisLivres: true,
  colisTotal: true,
  retardJoursOuvres: true,
} as const;

type LigneOl = {
  ol: string;
  flow: string;
  numeroErp: string | null;
  statut: string | null;
  groupeStatut: string;
  transporteur: string | null;
  dateExpedition: Date | null;
  dateLivraisonPrevue: Date | null;
  dateRendezVous: Date | null;
  dateLivraison: Date | null;
  nbColis: number | null;
  colisLivres: number | null;
  colisTotal: number | null;
  retardJoursOuvres: number | null;
};

const versResumable = (l: LigneOl): LivraisonResumable => ({
  statut: l.statut,
  groupeStatut: l.groupeStatut,
  transporteur: l.transporteur,
  datePrevue: l.dateLivraisonPrevue,
  dateLivraison: l.dateLivraison,
  colisLivres: l.colisLivres,
  colisTotal: l.colisTotal,
  nbColis: l.nbColis,
});

const versDetail = (l: LigneOl): DetailLivraison => ({
  olNumber: l.ol,
  flow: l.flow,
  statut: l.statut,
  groupe: l.groupeStatut,
  transporteur: l.transporteur,
  dateExpedition: jourTexte(l.dateExpedition),
  datePrevue: jourTexte(l.dateLivraisonPrevue),
  dateLivraison: jourTexte(l.dateLivraison),
  dateRendezVous: jourTexte(l.dateRendezVous),
  colisLivres: l.colisLivres,
  colisTotal: l.colisTotal,
  retardJoursOuvres: l.retardJoursOuvres,
});

/** Anomalies d'abord, livrées et annulées en dernier ; à égalité, numéro d'OL croissant (ordre stable). */
export function trierLivraisons(lignes: LigneOl[]): LigneOl[] {
  return [...lignes].sort((a, b) => rangAffichage(a.groupeStatut) - rangAffichage(b.groupeStatut) || a.ol.localeCompare(b.ol));
}

/**
 * Lecture du suivi logistique DeliveryFlow. Les textes sont renvoyés tels quels (texte brut) : c'est au front de les
 * afficher comme du texte, jamais comme du HTML. Les routes qui s'en servent (commandes, magasin) ne l'appellent que
 * pour des commandes ou magasins déjà filtrés par rôle et périmètre.
 */
@Injectable()
export class LogistiqueService {
  private readonly logger = new Logger(LogistiqueService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(LOGISTIQUE_CONFIG) private readonly config: ConfigLogistique,
  ) {}

  /** Fraîcheur de la projection : périmée si DeliveryFlow l'indique ou si la synchro n'a pas réussi depuis plus d'une heure. */
  async fraicheur(): Promise<Fraicheur> {
    const etat = await this.prisma.synchroLogistique.findUnique({
      where: { id: ID_SYNCHRO },
      select: { publishedAt: true, stale: true, derniereSynchroOkAt: true },
    });
    const ok = etat?.derniereSynchroOkAt ?? null;
    return {
      publishedAt: etat?.publishedAt?.toISOString() ?? null,
      stale: !etat || etat.stale || !ok || Date.now() - ok.getTime() > PEREMPTION_MS,
    };
  }

  /**
   * Résumés de livraison pour un lot de commandes (un seul appel à la base pour toute la page, pas de N+1), indexés par
   * numéro de commande ERP. Les commandes sans livraison n'ont pas d'entrée. Les OL hors périmètre sont ignorés.
   */
  async livraisonsParNumeros(numeros: (string | null | undefined)[]): Promise<Map<string, LivraisonCommande>> {
    try {
      return await this.chargerParNumeros(numeros);
    } catch (e) {
      // Un défaut du suivi logistique ne doit jamais empêcher d'afficher les commandes.
      this.logger.warn(`Livraisons indisponibles pour la liste (${e instanceof Error ? e.name : 'inconnue'}).`);
      return new Map();
    }
  }

  private async chargerParNumeros(numeros: (string | null | undefined)[]): Promise<Map<string, LivraisonCommande>> {
    const resultat = new Map<string, LivraisonCommande>();
    const liste = [...new Set(numeros.filter((n): n is string => !!n))];
    if (liste.length === 0) return resultat;

    const lignes = await this.prisma.suiviLogistique.findMany({
      where: { numeroErp: { in: liste }, horsPerimetreAt: null },
      select: SELECT_OL,
      orderBy: { ol: 'asc' },
    });
    if (lignes.length === 0) return resultat;

    const parNumero = new Map<string, LigneOl[]>();
    for (const l of lignes) {
      if (!l.numeroErp) continue;
      const g = parNumero.get(l.numeroErp);
      if (g) g.push(l);
      else parNumero.set(l.numeroErp, [l]);
    }
    const fraicheur = await this.fraicheur();
    for (const [numero, ols] of parNumero) {
      const r = resumerLivraisons(ols.map(versResumable));
      if (r) resultat.set(numero, { ...r, fraicheur });
    }
    return resultat;
  }

  /**
   * Numéros de commandes ERP dont le suivi RÉSUMÉ (celui de la pastille) tombe dans un des groupes : on résume toutes
   * les OL d'une commande avant de filtrer, pour que le filtre et la colonne « Livraison » disent la même chose.
   */
  async numerosParGroupes(groupes: readonly GroupeStatut[]): Promise<string[]> {
    const lignes = await this.prisma.suiviLogistique.findMany({
      where: { numeroErp: { not: null }, horsPerimetreAt: null },
      select: SELECT_OL,
      orderBy: { ol: 'asc' },
    });
    const parNumero = new Map<string, LigneOl[]>();
    for (const l of lignes) {
      const g = parNumero.get(l.numeroErp!);
      if (g) g.push(l);
      else parNumero.set(l.numeroErp!, [l]);
    }
    const voulus = new Set(groupes);
    return [...parNumero]
      .filter(([, ols]) => {
        const r = resumerLivraisons(ols.map(versResumable));
        return !!r && voulus.has(r.groupe);
      })
      .map(([numero]) => numero);
  }

  /** Résumé + détail par OL (plafonné à 50, trié) d'une commande ; `livraison` est null si aucune OL n'est liée. */
  async livraisonsDeLaCommande(numero: string | null | undefined): Promise<{
    livraison: LivraisonCommande | null;
    livraisons: DetailLivraison[];
    livraisonsTotal: number;
  }> {
    const vide = { livraison: null, livraisons: [], livraisonsTotal: 0 };
    if (!numero) return vide;
    try {
      return await this.chargerDeLaCommande(numero);
    } catch (e) {
      this.logger.warn(`Livraisons indisponibles pour une commande (${e instanceof Error ? e.name : 'inconnue'}).`);
      return vide;
    }
  }

  private async chargerDeLaCommande(numero: string): Promise<{
    livraison: LivraisonCommande | null;
    livraisons: DetailLivraison[];
    livraisonsTotal: number;
  }> {
    const vide = { livraison: null, livraisons: [], livraisonsTotal: 0 };
    const lignes = await this.prisma.suiviLogistique.findMany({
      where: { numeroErp: numero, horsPerimetreAt: null },
      select: SELECT_OL,
      orderBy: { ol: 'asc' },
    });
    if (lignes.length === 0) return vide;
    const resume = resumerLivraisons(lignes.map(versResumable));
    if (!resume) return vide;
    const fraicheur = await this.fraicheur();
    return {
      livraison: { ...resume, fraicheur },
      livraisons: trierLivraisons(lignes).slice(0, MAX_DETAIL).map(versDetail),
      livraisonsTotal: lignes.length,
    };
  }

  /**
   * Livraisons d'un magasin (celles de ses commandes rattachées). Magasin hors périmètre de l'appelant
   * (utilisateur / secteur / région, même règle que « Mes clients ») ou inexistant : 404.
   */
  async livraisonsDuClient(clientId: string, user: Appelant, limit = 50) {
    const client = await this.prisma.client.findFirst({
      where: { id: clientId, deletedAt: null, ...(await filtreClientsDuPerimetre(this.prisma, user)) },
      select: { id: true },
    });
    if (!client) throw new NotFoundException(`Client ${clientId} introuvable`);

    const [lignes, total, fraicheur] = await Promise.all([
      this.prisma.suiviLogistique.findMany({
        where: { clientId, horsPerimetreAt: null },
        orderBy: [{ dateExpedition: { sort: 'desc', nulls: 'last' } }, { ol: 'desc' }],
        take: limit,
        select: { ...SELECT_OL, commande: { select: { id: true, numero: true } } },
      }),
      this.prisma.suiviLogistique.count({ where: { clientId, horsPerimetreAt: null } }),
      this.fraicheur(),
    ]);
    return {
      fraicheur,
      total,
      items: lignes.map((l) => ({ ...versDetail(l), commande: l.commande })),
    };
  }

  /** État de la synchronisation (ADMIN) : jamais de jeton, d'URL, de checkpoint ni de curseur, seulement des indicateurs. */
  async etat() {
    const [e, parFlux, parGroupe, horsPerimetre, sansCommande] = await Promise.all([
      this.prisma.synchroLogistique.findUnique({ where: { id: ID_SYNCHRO } }),
      this.prisma.suiviLogistique.groupBy({ by: ['flow'], where: { horsPerimetreAt: null }, _count: { _all: true } }),
      this.prisma.suiviLogistique.groupBy({ by: ['groupeStatut'], where: { horsPerimetreAt: null }, _count: { _all: true } }),
      this.prisma.suiviLogistique.count({ where: { horsPerimetreAt: { not: null } } }),
      this.prisma.suiviLogistique.count({ where: { horsPerimetreAt: null, commandeId: null } }),
    ]);
    const ok = e?.derniereSynchroOkAt ?? null;
    return {
      actif: this.config.actif,
      raisonInactif: this.config.actif ? null : this.config.raison,
      flux: this.config.flux,
      checkpointPresent: !!e?.checkpoint,
      derniereSynchroOkAt: ok,
      dernierInstantaneAt: e?.dernierSnapshotAt ?? null,
      derniereTentativeAt: e?.derniereTentativeAt ?? null,
      publishedAt: e?.publishedAt ?? null,
      stale: !e || e.stale || !ok || Date.now() - ok.getTime() > PEREMPTION_MS,
      derniereErreur: e?.derniereErreur ?? null,
      derniereErreurAt: e?.derniereErreurAt ?? null,
      erreursConsecutives: e?.erreursConsecutives ?? 0,
      prochaineTentativeApres: e?.prochaineTentativeApres ?? null,
      enCours: !!e?.verrouJusqua && e.verrouJusqua.getTime() > Date.now(),
      livraisons: {
        dansPerimetre: parFlux.reduce((s, x) => s + x._count._all, 0),
        horsPerimetre,
        sansCommande,
        parFlux: Object.fromEntries(parFlux.map((x) => [x.flow, x._count._all])),
        parGroupe: Object.fromEntries(parGroupe.map((x) => [x.groupeStatut, x._count._all])),
      },
    };
  }
}
