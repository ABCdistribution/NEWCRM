import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigLogistique, LOGISTIQUE_CONFIG } from './logistique.config';
import { EtatSynchro, LogistiqueDepot } from './logistique.depot';
import {
  ChangementLogistique,
  DELIVERYFLOW_CLIENT,
  DeliveryFlowClient,
  ErreurDeliveryFlow,
  OrdreLogistique,
} from './logistique.types';

/** Bail du verrou d'exécution, prolongé à chaque page : une exécution plantée libère la place au bout de ce délai. */
const BAIL_MS = 10 * 60_000;
const TAILLE_PAGE = 200; // maximum accepté par l'API : moins d'appels sous le plafond de 60/min
const MAX_PAGES = 10_000; // garde-fou contre une pagination qui ne finirait jamais
const MAX_REPRISES_GLOBALES = 2; // lectures complètes consécutives après expiration, dans une même exécution
const MIN = 60_000;

export type StatutSynchro = 'DESACTIVEE' | 'OCCUPEE' | 'REPORTEE' | 'OK' | 'ECHEC';

export interface ResultatSynchro {
  statut: StatutSynchro;
  mode: 'INSTANTANE' | 'CHANGEMENTS' | null;
  /** Un checkpoint ou curseur expiré (ou une configuration de flux modifiée) a déclenché une lecture complète. */
  resynchro: boolean;
  pages: number;
  appliques: number;
  retires: number;
  reconcilies: number;
  invalides: number;
  erreur: string | null;
}

const resultatVide = (statut: StatutSynchro): ResultatSynchro => ({
  statut,
  mode: null,
  resynchro: false,
  pages: 0,
  appliques: 0,
  retires: 0,
  reconcilies: 0,
  invalides: 0,
  erreur: null,
});

/** Plus petit de plusieurs checkpoints (entiers en chaîne) ; null si l'un d'eux manque (on ne peut pas reprendre en incrémental). */
export function plusPetitCheckpoint(cps: (string | null)[]): string | null {
  if (cps.length === 0 || cps.some((c) => c === null)) return null;
  return (cps as string[]).reduce((a, b) => (BigInt(b) < BigInt(a) ? b : a));
}

/**
 * Synchronisation des livraisons depuis DeliveryFlow (lecture seule).
 *  - désactivée par défaut : sans client HTTP (LOGISTIQUE_API_ACTIVE ≠ « true »), aucune requête ni accès base ;
 *  - un seul passage à la fois (drapeau local + bail en base, valable entre processus) ;
 *  - lecture complète (une passe par flux configuré) tant qu'aucun checkpoint n'est connu, puis modifications depuis le
 *    checkpoint ; le checkpoint d'une lecture complète est celui de la PREMIÈRE page (le plus petit si plusieurs flux) ;
 *  - un checkpoint n'est retenu qu'après traitement durable des pages qu'il couvre : un échec en cours de route rejoue
 *    les mêmes pages, sans effet (écriture par remplacement) ;
 *  - 410 / curseur invalide : nouvelle lecture complète puis réconciliation (OL absents marqués hors périmètre, jamais
 *    supprimés ; un flux revenu vide n'est pas réconcilié) ;
 *  - le flux « web » n'est jamais lu ni stocké, même si l'API le renvoie.
 */
@Injectable()
export class LogistiqueSyncService {
  private readonly logger = new Logger(LogistiqueSyncService.name);
  private enCours = false;
  /** Horloge, remplaçable dans les tests. */
  horloge: () => Date = () => new Date();

  constructor(
    private readonly depot: LogistiqueDepot,
    @Inject(DELIVERYFLOW_CLIENT) private readonly client: DeliveryFlowClient | null,
    @Inject(LOGISTIQUE_CONFIG) private readonly config: ConfigLogistique,
  ) {}

  get actif(): boolean {
    return this.client !== null;
  }

  async synchroniser(): Promise<ResultatSynchro> {
    if (!this.client) return resultatVide('DESACTIVEE');
    if (this.enCours) return resultatVide('OCCUPEE');
    this.enCours = true;
    let verrou = false;
    try {
      const now = this.horloge();
      const etat = await this.depot.lireEtat();
      if (etat.prochaineTentativeApres && etat.prochaineTentativeApres > now) return resultatVide('REPORTEE');
      verrou = await this.depot.prendreVerrou(now, new Date(now.getTime() + BAIL_MS));
      if (!verrou) return resultatVide('OCCUPEE');
      await this.depot.noterTentative(now);

      const resultat = resultatVide('OK');
      try {
        await this.executer(this.client, etat, resultat);
        await this.relierSansBloquer();
        this.logger.log(
          `Synchro logistique (${resultat.mode}${resultat.resynchro ? ', resynchro' : ''}) : ${resultat.pages} page(s), ` +
            `${resultat.appliques} appliqué(s), ${resultat.retires} retiré(s), ${resultat.reconcilies} réconcilié(s), ` +
            `${resultat.invalides} invalide(s).`,
        );
        return resultat;
      } catch (e) {
        return await this.echouer(e, etat, resultat);
      }
    } catch (e) {
      // Base inaccessible avant même de pouvoir noter l'échec : rien à faire de plus, le prochain passage réessaie.
      this.logger.error(`Synchro logistique : erreur interne (${e instanceof Error ? e.name : 'inconnue'}).`);
      const r = resultatVide('ECHEC');
      r.erreur = 'erreur interne';
      return r;
    } finally {
      if (verrou) await this.depot.libererVerrou().catch(() => undefined);
      this.enCours = false;
    }
  }

  /** Le flux est-il l'un de ceux configurés ? (jamais `web`) */
  private fluxLu(flow: string): boolean {
    return (this.config.flux as string[]).includes(flow);
  }

  private get fluxCle(): string {
    return this.config.flux.join(',');
  }

  private async executer(client: DeliveryFlowClient, etat: EtatSynchro, r: ResultatSynchro): Promise<void> {
    const statut = await client.statut();
    // Périmée si l'API le dit pour l'un des flux lus (ou globalement si elle ne détaille pas les flux).
    const stale = statut.staleFlows.length > 0 ? statut.staleFlows.some((f) => this.fluxLu(f)) : statut.stale;
    const fraicheur = { publishedAt: statut.publishedAt, stale };

    let incremental = etat.checkpoint !== null && etat.fluxLus === this.fluxCle;
    if (etat.checkpoint !== null && !incremental) {
      r.resynchro = true;
      this.logger.warn('Synchro logistique : flux configurés modifiés, relecture complète.');
    }
    let reprises = 0;
    for (;;) {
      try {
        if (incremental) await this.lireChangements(client, etat.checkpoint as string, fraicheur, r);
        else await this.lireInstantane(client, fraicheur, r);
        return;
      } catch (e) {
        const expire = e instanceof ErreurDeliveryFlow && (e.type === 'RESYNC' || e.type === 'CURSEUR_INVALIDE');
        if (!expire || reprises >= MAX_REPRISES_GLOBALES) throw e;
        reprises++;
        r.resynchro = true;
        this.logger.warn('Synchro logistique : checkpoint ou curseur expiré, reprise par une lecture complète.');
        await this.depot.oublierCheckpoint();
        incremental = false;
      }
    }
  }

  /** Lecture complète : une passe par flux, puis réconciliation, puis checkpoint de la première page (le plus petit). */
  private async lireInstantane(
    client: DeliveryFlowClient,
    fraicheur: { publishedAt: Date | null; stale: boolean },
    r: ResultatSynchro,
  ): Promise<void> {
    r.mode = 'INSTANTANE';
    const snapshotId = randomUUID();
    const premiers: (string | null)[] = [];
    const fluxVides: string[] = [];
    let publishedAt = fraicheur.publishedAt;

    for (const flow of this.config.flux) {
      let cursor: string | undefined;
      let total = 0;
      const curseursVus = new Set<string>();
      for (let n = 0; ; n++) {
        if (n >= MAX_PAGES) throw new ErreurDeliveryFlow('INDISPONIBLE', 'pagination interrompue (trop de pages)');
        const page = await client.pageCommandes({ flow, cursor, limit: TAILLE_PAGE });
        if (n === 0) {
          premiers.push(page.checkpoint);
          publishedAt = publishedAt ?? page.publishedAt;
        }
        // Le flux « web » (ou tout flux non configuré) n'est jamais stocké, même s'il est renvoyé.
        const ordres = page.ordres.filter((o) => this.fluxLu(o.flow));
        await this.depot.enregistrerOrdres(ordres, { now: this.horloge(), snapshotId });
        r.pages++;
        r.appliques += ordres.length;
        r.invalides += page.invalides + (page.ordres.length - ordres.length);
        total += ordres.length;
        await this.depot.prolongerVerrou(new Date(this.horloge().getTime() + BAIL_MS));

        if (!page.nextCursor) break;
        if (curseursVus.has(page.nextCursor)) {
          throw new ErreurDeliveryFlow('INDISPONIBLE', 'pagination incohérente (curseur répété)');
        }
        curseursVus.add(page.nextCursor);
        cursor = page.nextCursor;
      }
      if (total === 0) {
        fluxVides.push(flow);
        this.logger.warn(`Synchro logistique : lecture vide pour un flux, réconciliation ignorée pour ce flux (${flow}).`);
      }
    }

    // Un instantané vide ne réconcilie pas : il viderait le suivi sur une réponse anormale.
    r.reconcilies = await this.depot.reconcilier({ snapshotId, now: this.horloge(), fluxEpargnes: fluxVides });
    const checkpoint = plusPetitCheckpoint(premiers);
    if (!checkpoint) {
      this.logger.warn('Synchro logistique : lecture complète sans checkpoint, la prochaine fois sera encore une lecture complète.');
      await this.depot.oublierCheckpoint();
    }
    await this.depot.cloturer({
      now: this.horloge(),
      checkpoint,
      publishedAt,
      stale: fraicheur.stale,
      fluxLus: this.fluxCle,
    });
  }

  /** Modifications depuis le checkpoint : chaque page est appliquée, puis son checkpoint retenu, avant la suivante. */
  private async lireChangements(
    client: DeliveryFlowClient,
    depart: string,
    fraicheur: { publishedAt: Date | null; stale: boolean },
    r: ResultatSynchro,
  ): Promise<void> {
    r.mode = 'CHANGEMENTS';
    let since = depart;
    for (let n = 0; n < MAX_PAGES; n++) {
      const page = await client.pageChangements({ since, limit: TAILLE_PAGE });
      const bilan = await this.appliquerChangements(page.changements);
      r.pages++;
      r.appliques += bilan.appliques;
      r.retires += bilan.retires;
      r.invalides += page.invalides + bilan.ignores;
      if (page.hasMore && (!page.checkpoint || page.checkpoint === since)) {
        throw new ErreurDeliveryFlow('INDISPONIBLE', 'pagination incohérente (checkpoint absent ou sans progression)');
      }
      if (page.checkpoint) {
        since = page.checkpoint;
        await this.depot.poserCheckpoint(since); // seulement après traitement durable de la page
      }
      await this.depot.prolongerVerrou(new Date(this.horloge().getTime() + BAIL_MS));
      if (!page.hasMore) {
        await this.depot.cloturer({ now: this.horloge(), checkpoint: null, publishedAt: fraicheur.publishedAt, stale: fraicheur.stale });
        return;
      }
    }
    throw new ErreurDeliveryFlow('INDISPONIBLE', 'pagination interrompue (trop de pages)');
  }

  /**
   * Applique une page de changements dans l'ordre reçu (le dernier évènement d'un OL l'emporte). `remove` = sorti du
   * périmètre de l'API : marqué hors périmètre, jamais supprimé (l'annulation est le statut ANNULE, pas un remove).
   * Un upsert d'un flux non configuré (dont `web`) n'est pas stocké ; si l'OL était connu, il sort du périmètre.
   */
  private async appliquerChangements(changements: ChangementLogistique[]): Promise<{ appliques: number; retires: number; ignores: number }> {
    const dernier = new Map<string, ChangementLogistique>();
    for (const c of changements) dernier.set(c.ol, c);
    const upserts: OrdreLogistique[] = [];
    const aRetirer: string[] = [];
    let ignores = 0;
    for (const c of dernier.values()) {
      if (c.operation === 'remove') aRetirer.push(c.ol);
      else if (this.fluxLu(c.ordre.flow)) upserts.push(c.ordre);
      else {
        ignores++;
        aRetirer.push(c.ol);
      }
    }
    const now = this.horloge();
    await this.depot.enregistrerOrdres(upserts, { now });
    const retires = await this.depot.retirerOrdres(aRetirer, now);
    return { appliques: upserts.length, retires, ignores };
  }

  /** Rattachement tardif commande / client ; un échec ici ne remet pas en cause la synchro. */
  private async relierSansBloquer(): Promise<void> {
    try {
      const relies = await this.depot.relierOrphelins(this.horloge());
      if (relies > 0) this.logger.log(`Synchro logistique : ${relies} OL rattaché(s) a posteriori.`);
    } catch (e) {
      this.logger.warn(`Synchro logistique : rattachement tardif en échec (${e instanceof Error ? e.name : 'inconnue'}).`);
    }
  }

  /** Enregistre l'échec et le délai avant la prochaine tentative ; l'état (checkpoint, données) reste intact. */
  private async echouer(e: unknown, etat: EtatSynchro, r: ResultatSynchro): Promise<ResultatSynchro> {
    const now = this.horloge();
    let message: string;
    let delai: number;
    if (e instanceof ErreurDeliveryFlow) {
      message = e.message;
      const n = Math.min(etat.erreursConsecutives, 3);
      switch (e.type) {
        case 'AUTH':
        case 'ACCES':
          delai = 60 * MIN; // jeton ou filtre réseau à corriger : inutile de réessayer toutes les 10 minutes
          break;
        case 'LIMITE':
          delai = Math.max(e.retryApresMs ?? 0, MIN);
          break;
        case 'REQUETE':
          delai = 60 * MIN;
          break;
        case 'INDISPONIBLE':
          delai = 10 * MIN * 2 ** n; // 10, 20, 40, 80 minutes
          break;
        default: // reprise complète impossible deux fois de suite
          delai = 30 * MIN;
      }
    } else {
      // Le détail d'une erreur interne (base, code) reste dans le journal serveur ; seul son type est conservé.
      message = `erreur interne (${e instanceof Error ? e.name : 'inconnue'})`;
      this.logger.error(`Synchro logistique : ${e instanceof Error ? e.message : String(e)}`);
      delai = 10 * MIN;
    }
    if (e instanceof ErreurDeliveryFlow) this.logger.warn(`Synchro logistique en échec : ${message}.`);
    r.statut = 'ECHEC';
    r.erreur = message;
    await this.depot
      .enregistrerEchec({ now, message, prochaineTentativeApres: new Date(now.getTime() + delai) })
      .catch(() => this.logger.error('Synchro logistique : échec non enregistré (base inaccessible).'));
    return r;
  }
}
