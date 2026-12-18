import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { StatutCommandeApk } from '@crm/database';
import { PrismaService } from '../prisma/prisma.service';

const PERIODE_MS = 60 * 60_000;
const JOUR_MS = 24 * 60 * 60_000;
/** Les brouillons plus anciens ne déclenchent pas de rappel (évite une rafale à la mise en service). */
const ANCIENNETE_MAX_JOURS = 30;
const LOT = 200;

/**
 * Rappel au promoteur d'une commande EN_ATTENTE (brouillon) non envoyée depuis N jours CALENDAIRES (le plus simple,
 * sans calendrier des jours fériés) : COMMANDE_ATTENTE_RAPPEL_JOURS, défaut 2 ; 0 ou négatif = désactivé.
 * Une notification `RAPPEL_COMMANDE_ATTENTE` par commande, une seule fois : le `lien` porte l'id de la commande et sert
 * de clé d'unicité (pas de migration). La cloche de l'app mobile lit déjà `GET /notifications/me`, rien à y ajouter.
 * Périmètre : la notification n'est adressée qu'au promoteur propriétaire de la commande.
 */
@Injectable()
export class CommandeRappelService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CommandeRappelService.name);
  private readonly jours = (() => {
    const n = Number(process.env.COMMANDE_ATTENTE_RAPPEL_JOURS);
    return process.env.COMMANDE_ATTENTE_RAPPEL_JOURS?.trim() && Number.isFinite(n) ? Math.floor(n) : 2;
  })();
  private minuteur?: NodeJS.Timeout;
  private demarrage?: NodeJS.Timeout;
  private enCours = false;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    if (this.jours <= 0) {
      this.logger.log('Rappel des commandes en attente désactivé.');
      return;
    }
    this.demarrage = setTimeout(() => void this.lancer(), 5 * 60_000);
    this.demarrage.unref();
    this.minuteur = setInterval(() => void this.lancer(), PERIODE_MS);
    this.minuteur.unref();
  }

  onModuleDestroy() {
    if (this.demarrage) clearTimeout(this.demarrage);
    if (this.minuteur) clearInterval(this.minuteur);
  }

  private async lancer(): Promise<void> {
    try {
      await this.rappeler();
    } catch (e) {
      this.logger.error(`Rappel commandes en attente interrompu (${e instanceof Error ? e.message : 'inconnue'}).`);
    }
  }

  /** Un passage ; retourne le nombre de notifications créées. */
  async rappeler(maintenant = new Date()): Promise<number> {
    if (this.jours <= 0 || this.enCours) return 0;
    this.enCours = true;
    try {
      const commandes = await this.prisma.commandeApk.findMany({
        where: {
          statut: StatutCommandeApk.EN_ATTENTE,
          createdAt: {
            lte: new Date(maintenant.getTime() - this.jours * JOUR_MS),
            gte: new Date(maintenant.getTime() - ANCIENNETE_MAX_JOURS * JOUR_MS),
          },
          promoteur: { isActive: true },
        },
        orderBy: { createdAt: 'asc' },
        take: LOT,
        select: {
          id: true,
          createdAt: true,
          promoteurId: true,
          clientId: true,
          client: { select: { enseigne: true, ville: true } },
        },
      });
      let creees = 0;
      for (const c of commandes) {
        const lien = `/commandes/en-attente/${c.id}`;
        const deja = await this.prisma.notification.findFirst({
          where: { userId: c.promoteurId, type: 'RAPPEL_COMMANDE_ATTENTE', lien },
          select: { id: true },
        });
        if (deja) continue;
        const depuis = Math.max(this.jours, Math.floor((maintenant.getTime() - c.createdAt.getTime()) / JOUR_MS));
        const lieu = [c.client.enseigne.trim(), c.client.ville?.trim()].filter(Boolean).join(' — ');
        await this.prisma.notification.create({
          data: {
            userId: c.promoteurId,
            type: 'RAPPEL_COMMANDE_ATTENTE',
            titre: 'Commande en attente',
            message: `${lieu} : votre commande est en attente depuis ${depuis} jours. Pensez à l'envoyer.`,
            lien,
            clientId: c.clientId,
          },
        });
        creees++;
      }
      if (creees > 0) this.logger.log(`Rappel commandes en attente : ${creees} notification(s).`);
      return creees;
    } finally {
      this.enCours = false;
    }
  }
}
