import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { PlanningsService, type Appelant } from '../plannings/plannings.service';
import { filtreClientsDuPerimetre } from '../common/perimetre-clients.util';
import { perimetreEquipe } from '../common/perimetre-users.util';

const DATE_FMT = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });

@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly plannings: PlanningsService,
  ) {}

  /**
   * Relance le promoteur d'une visite planifiée non effectuée.
   * Aujourd'hui : notification in-app (ABC Sales) ; demain : la même API alimentera
   * l'app mobile (+ push Firebase quand elle existera).
   */
  async relancerVisite(planningId: string, emetteur: Appelant) {
    const emetteurId = emetteur.id;
    const planning = await this.prisma.planning.findFirst({
      where: { id: planningId, deletedAt: null },
      select: {
        id: true,
        fait: true,
        datePassage: true,
        promoteurId: true,
        clientId: true,
        client: { select: { enseigne: true, ville: true } },
      },
    });
    if (!planning) throw new NotFoundException('Visite planifiée introuvable');
    // Périmètre : le promoteur doit relever de l'émetteur (404 sinon).
    await this.plannings.verifierAcces(emetteur, planning.promoteurId, true);
    if (planning.fait) throw new ConflictException('Cette visite a déjà été effectuée');

    const lieu = [planning.client.enseigne.trim(), planning.client.ville?.trim()]
      .filter(Boolean)
      .join(' — ');
    const quand = DATE_FMT.format(new Date(planning.datePassage));

    return this.prisma.notification.create({
      data: {
        userId: planning.promoteurId,
        emetteurId,
        type: 'RELANCE_VISITE',
        titre: 'Relance visite',
        message: `${lieu} : la visite du ${quand} n'a pas été effectuée. Merci de la replanifier ou de la réaliser.`,
        lien: '/tournees',
        clientId: planning.clientId, // lien explicite vers le magasin concerné
      },
      select: { id: true, userId: true, titre: true, message: true, clientId: true, createdAt: true },
    });
  }

  /**
   * Relance d'un membre de l'équipe (ABC Pilot Mobile — « Mon équipe »).
   * Un DR ne peut relancer que ses propres collaborateurs (directeurId AD).
   * `clientId` (facultatif) rattache la relance à un magasin : il doit appartenir au périmètre de l'émetteur
   * (même règle que `GET /clients/:id`, hors périmètre = 404). Absent : la notification n'est liée à aucun magasin.
   */
  async relancerMembre(
    userId: string,
    message: string,
    emetteur: { id: string; role: string; idRepr: string | null; regionId?: string | null },
    clientId?: string,
  ) {
    // Même périmètre d'équipe que les autres routes (`perimetreEquipe`) : DR = sa région OU son équipe directe,
    // CS = ses secteurs OU son équipe directe, ADMIN / DIRECTION = tous ; autres rôles : personne.
    const equipe = perimetreEquipe(emetteur);
    const cible = equipe
      ? await this.prisma.user.findFirst({
          where: { AND: [{ id: userId, isActive: true }, equipe] },
          select: { id: true },
        })
      : null;
    if (!cible) {
      throw new NotFoundException('Membre introuvable dans votre équipe');
    }
    if (clientId) {
      const client = await this.prisma.client.findFirst({
        where: { id: clientId, deletedAt: null, ...(await filtreClientsDuPerimetre(this.prisma, emetteur)) },
        select: { id: true },
      });
      if (!client) throw new NotFoundException(`Client ${clientId} introuvable`);
    }
    return this.prisma.notification.create({
      data: {
        userId: cible.id,
        emetteurId: emetteur.id,
        type: 'RELANCE_MEMBRE',
        titre: 'Relance de votre responsable',
        message: message.trim(),
        lien: '/pilotage/ma-tournee',
        clientId: clientId ?? null,
      },
      select: { id: true, userId: true, titre: true, message: true, clientId: true, createdAt: true },
    });
  }

  /** Boîte de réception de l'utilisateur courant : 20 dernières + compteur non lues. */
  async boite(userId: string) {
    const [items, nonLues] = await Promise.all([
      this.prisma.notification.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        take: 20,
        select: {
          id: true,
          type: true,
          titre: true,
          message: true,
          lien: true,
          clientId: true,
          luAt: true,
          createdAt: true,
          emetteur: { select: { displayName: true } },
          // Classe du magasin lié (la notification appartient à l'utilisateur, aucun autre magasin n'est exposé).
          client: { select: { niveauClass: true } },
        },
      }),
      this.prisma.notification.count({ where: { userId, luAt: null } }),
    ]);
    return { nonLues, items };
  }

  /** Marque toutes les notifications de l'utilisateur comme lues. */
  async toutMarquerLu(userId: string) {
    const res = await this.prisma.notification.updateMany({
      where: { userId, luAt: null },
      data: { luAt: new Date() },
    });
    return { marquees: res.count };
  }

  /** Marque une notification de l'utilisateur comme lue (idempotent). */
  async marquerLu(id: string, userId: string) {
    const notif = await this.prisma.notification.findFirst({
      where: { id, userId },
      select: { id: true, luAt: true },
    });
    if (!notif) throw new NotFoundException('Notification introuvable');
    if (notif.luAt) return notif;
    return this.prisma.notification.update({
      where: { id },
      data: { luAt: new Date() },
      select: { id: true, luAt: true },
    });
  }
}
