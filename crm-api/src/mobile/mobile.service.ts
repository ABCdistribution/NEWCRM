import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { EtatMobileDto } from './dto/etat-mobile.dto';

const MAX_APPAREILS_PAR_UTILISATEUR = 10;

@Injectable()
export class MobileService {
  constructor(private readonly prisma: PrismaService) {}

  /** Enregistre l'état d'un téléphone (upsert sur utilisateur + installation). Idempotent. */
  async enregistrerEtat(userId: string, dto: EtatMobileDto) {
    const erreur = dto.derniereErreur?.trim().slice(0, 500) || null;
    const maintenant = new Date();
    const synchro = dto.derniereSynchroAt ? new Date(dto.derniereSynchroAt) : null;
    const donnees = {
      modele: dto.modele?.trim() || null,
      systeme: dto.systeme?.trim() || null,
      versionApp: dto.versionApp.trim(),
      buildApp: dto.buildApp ?? null,
      dernierContactAt: maintenant,
      derniereSynchroAt: synchro && synchro.getTime() > maintenant.getTime() ? maintenant : synchro,
      visitesEnAttente: dto.visitesEnAttente ?? 0,
      commandesEnAttente: dto.commandesEnAttente ?? 0,
      derniereErreur: erreur,
    };
    await this.prisma.$transaction(async (tx) => {
      const existant = await tx.appareilMobile.findUnique({
        where: { userId_idAppareil: { userId, idAppareil: dto.idAppareil } },
        select: { id: true },
      });
      if (!existant) {
        // Plafond par utilisateur : on évince les appareils au dernier contact le plus ancien.
        const anciens = await tx.appareilMobile.findMany({
          where: { userId },
          orderBy: { dernierContactAt: 'desc' },
          skip: MAX_APPAREILS_PAR_UTILISATEUR - 1,
          select: { id: true },
        });
        if (anciens.length) await tx.appareilMobile.deleteMany({ where: { id: { in: anciens.map((a) => a.id) } } });
      }
      await tx.appareilMobile.upsert({
        where: { userId_idAppareil: { userId, idAppareil: dto.idAppareil } },
        create: { userId, idAppareil: dto.idAppareil, ...donnees },
        update: donnees,
      });
    });
    return { ok: true, versionMinimale: process.env.APP_VERSION_MINIMALE?.trim() || null };
  }
}
