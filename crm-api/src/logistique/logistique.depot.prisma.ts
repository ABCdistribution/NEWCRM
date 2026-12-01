import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ClotureSynchro, EtatSynchro, LogistiqueDepot, ReconciliationSynchro } from './logistique.depot';
import { resoudreLiensLot } from './logistique.liaison';
import { OrdreLogistique } from './logistique.types';

const ID_SYNCHRO = 'deliveryflow';
const LOT_ORPHELINS = 500;
const DELAI_NOUVELLE_TENTATIVE_LIAISON_MS = 60 * 60_000;

const ETAT_VIDE: EtatSynchro = {
  checkpoint: null,
  derniereSynchroOkAt: null,
  dernierSnapshotAt: null,
  fluxLus: null,
  derniereTentativeAt: null,
  publishedAt: null,
  stale: false,
  derniereErreur: null,
  derniereErreurAt: null,
  erreursConsecutives: 0,
  prochaineTentativeApres: null,
  verrouJusqua: null,
};

/** Champs recopiés de la livraison DeliveryFlow vers la table de suivi (aucune donnée du client livré). */
function donneesOrdre(o: OrdreLogistique) {
  return {
    flow: o.flow,
    commercialType: o.commercialType,
    commandeInitiale: o.commandeInitiale,
    numeroErp: o.numeroErp,
    codeClient: o.codeClient,
    referenceClient: o.referenceClient,
    statut: o.statut,
    groupeStatut: o.groupeStatut,
    transporteur: o.transporteur,
    dateExpedition: o.dateExpedition,
    dateLivraisonPrevue: o.dateLivraisonPrevue,
    dateRendezVous: o.dateRendezVous,
    dateLivraison: o.dateLivraison,
    nbColis: o.nbColis,
    nbPalettes: o.nbPalettes,
    poids: o.poids,
    colisLivres: o.colisLivres,
    colisTotal: o.colisTotal,
    retardJoursOuvres: o.retardJoursOuvres,
  };
}

@Injectable()
export class LogistiqueDepotPrisma extends LogistiqueDepot {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async lireEtat(): Promise<EtatSynchro> {
    const e = await this.prisma.synchroLogistique.findUnique({ where: { id: ID_SYNCHRO } });
    if (!e) return { ...ETAT_VIDE };
    return {
      checkpoint: e.checkpoint,
      derniereSynchroOkAt: e.derniereSynchroOkAt,
      dernierSnapshotAt: e.dernierSnapshotAt,
      fluxLus: e.fluxLus,
      derniereTentativeAt: e.derniereTentativeAt,
      publishedAt: e.publishedAt,
      stale: e.stale,
      derniereErreur: e.derniereErreur,
      derniereErreurAt: e.derniereErreurAt,
      erreursConsecutives: e.erreursConsecutives,
      prochaineTentativeApres: e.prochaineTentativeApres,
      verrouJusqua: e.verrouJusqua,
    };
  }

  async prendreVerrou(now: Date, jusqua: Date): Promise<boolean> {
    await this.prisma.synchroLogistique.upsert({ where: { id: ID_SYNCHRO }, create: { id: ID_SYNCHRO }, update: {} });
    // Atomique : un seul processus voit count = 1 tant que le bail n'est pas expiré.
    const { count } = await this.prisma.synchroLogistique.updateMany({
      where: { id: ID_SYNCHRO, OR: [{ verrouJusqua: null }, { verrouJusqua: { lt: now } }] },
      data: { verrouJusqua: jusqua },
    });
    return count === 1;
  }

  async prolongerVerrou(jusqua: Date): Promise<void> {
    await this.prisma.synchroLogistique.updateMany({ where: { id: ID_SYNCHRO }, data: { verrouJusqua: jusqua } });
  }

  async libererVerrou(): Promise<void> {
    await this.prisma.synchroLogistique.updateMany({ where: { id: ID_SYNCHRO }, data: { verrouJusqua: null } });
  }

  async noterTentative(now: Date): Promise<void> {
    await this.prisma.synchroLogistique.upsert({
      where: { id: ID_SYNCHRO },
      create: { id: ID_SYNCHRO, derniereTentativeAt: now },
      update: { derniereTentativeAt: now },
    });
  }

  async enregistrerOrdres(ordres: OrdreLogistique[], { now, snapshotId }: { now: Date; snapshotId?: string }): Promise<void> {
    if (ordres.length === 0) return;
    // Un OL présent plusieurs fois dans la page : le dernier gagne.
    const uniques = [...new Map(ordres.map((o) => [o.ol, o])).values()];
    const liens = await resoudreLiensLot(this.prisma, uniques);
    // Remplacement complet de la ligne : rejouable sans effet. Une seule transaction par page.
    await this.prisma.$transaction(
      uniques.map((o) => {
        const l = liens.get(o.ol) ?? { clientId: null, commandeId: null };
        const donnees = {
          ...donneesOrdre(o),
          horsPerimetreAt: null,
          commandeId: l.commandeId,
          clientId: l.clientId,
          liaisonTenteeAt: o.numeroErp && !(l.commandeId && l.clientId) ? now : null,
          ...(snapshotId ? { synchroId: snapshotId } : {}),
        };
        return this.prisma.suiviLogistique.upsert({ where: { ol: o.ol }, create: { ol: o.ol, ...donnees }, update: donnees });
      }),
    );
  }

  async retirerOrdres(ols: string[], now: Date): Promise<number> {
    if (ols.length === 0) return 0;
    const { count } = await this.prisma.suiviLogistique.updateMany({
      where: { ol: { in: [...new Set(ols)] }, horsPerimetreAt: null },
      data: { horsPerimetreAt: now },
    });
    return count;
  }

  async reconcilier(r: ReconciliationSynchro): Promise<number> {
    const { count } = await this.prisma.suiviLogistique.updateMany({
      where: {
        horsPerimetreAt: null,
        OR: [{ synchroId: null }, { synchroId: { not: r.snapshotId } }],
        ...(r.fluxEpargnes.length ? { flow: { notIn: r.fluxEpargnes } } : {}),
      },
      data: { horsPerimetreAt: r.now },
    });
    return count;
  }

  async poserCheckpoint(checkpoint: string): Promise<void> {
    await this.prisma.synchroLogistique.upsert({
      where: { id: ID_SYNCHRO },
      create: { id: ID_SYNCHRO, checkpoint },
      update: { checkpoint },
    });
  }

  async cloturer(c: ClotureSynchro): Promise<void> {
    const etat = {
      derniereSynchroOkAt: c.now,
      publishedAt: c.publishedAt,
      stale: c.stale,
      derniereErreur: null,
      erreursConsecutives: 0,
      prochaineTentativeApres: null,
      ...(c.checkpoint ? { checkpoint: c.checkpoint } : {}),
      ...(c.fluxLus !== undefined ? { dernierSnapshotAt: c.now, fluxLus: c.fluxLus } : {}),
    };
    await this.prisma.synchroLogistique.upsert({ where: { id: ID_SYNCHRO }, create: { id: ID_SYNCHRO, ...etat }, update: etat });
  }

  async oublierCheckpoint(): Promise<void> {
    await this.prisma.synchroLogistique.updateMany({ where: { id: ID_SYNCHRO }, data: { checkpoint: null } });
  }

  async enregistrerEchec(arg: { now: Date; message: string; prochaineTentativeApres: Date | null }): Promise<void> {
    const data = { derniereErreur: arg.message.slice(0, 500), derniereErreurAt: arg.now, prochaineTentativeApres: arg.prochaineTentativeApres };
    await this.prisma.synchroLogistique.upsert({
      where: { id: ID_SYNCHRO },
      create: { id: ID_SYNCHRO, ...data, erreursConsecutives: 1 },
      update: { ...data, erreursConsecutives: { increment: 1 } },
    });
  }

  async relierOrphelins(now: Date): Promise<number> {
    const avant = new Date(now.getTime() - DELAI_NOUVELLE_TENTATIVE_LIAISON_MS);
    const lot = await this.prisma.suiviLogistique.findMany({
      where: {
        horsPerimetreAt: null,
        numeroErp: { not: null },
        OR: [{ commandeId: null }, { clientId: null }],
        AND: [{ OR: [{ liaisonTenteeAt: null }, { liaisonTenteeAt: { lt: avant } }] }],
      },
      select: { ol: true, numeroErp: true, clientId: true, commandeId: true },
      orderBy: [{ liaisonTenteeAt: { sort: 'asc', nulls: 'first' } }, { ol: 'asc' }],
      take: LOT_ORPHELINS,
    });
    if (lot.length === 0) return 0;
    const liens = await resoudreLiensLot(this.prisma, lot);
    let relies = 0;
    for (const o of lot) {
      const l = liens.get(o.ol);
      const clientId = o.clientId ?? l?.clientId ?? null;
      const commandeId = o.commandeId ?? l?.commandeId ?? null;
      if (clientId !== o.clientId || commandeId !== o.commandeId) relies++;
      await this.prisma.suiviLogistique.update({
        where: { ol: o.ol },
        data: { clientId, commandeId, liaisonTenteeAt: commandeId && clientId ? null : now },
      });
    }
    return relies;
  }
}
