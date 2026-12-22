import { Injectable } from '@nestjs/common';
import { Prisma } from '@crm/database';
import { PrismaService } from '../prisma/prisma.service';
import { JournalQuery } from './dto/journal.query';
import { NIVEAUX_JOURNAL } from '../mobile/journal.utils';

/** Lecture seule du journal de suivi des applis mobiles (ADMIN, via AdminController). */
@Injectable()
export class JournalAdminService {
  constructor(private readonly prisma: PrismaService) {}

  async lister(q: JournalQuery) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 50;
    const where: Prisma.JournalMobileWhereInput = {};
    if (q.userId) where.userId = q.userId;
    if (q.niveau) where.niveau = { in: q.niveau.split(',') };
    if (q.type) where.type = q.type;
    if (q.idAppareil) where.idAppareil = q.idAppareil;
    if (q.depuis || q.jusqua) {
      where.recuLe = { ...(q.depuis ? { gte: new Date(q.depuis) } : {}), ...(q.jusqua ? { lte: new Date(q.jusqua) } : {}) };
    }
    if (q.q) where.message = { contains: q.q, mode: 'insensitive' };

    const [total, lignes] = await Promise.all([
      this.prisma.journalMobile.count({ where }),
      this.prisma.journalMobile.findMany({
        where,
        orderBy: [{ recuLe: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        include: { user: { select: { displayName: true, role: true } } },
      }),
    ]);
    return {
      data: lignes.map((l) => ({
        id: l.id,
        userId: l.userId,
        displayName: l.user.displayName,
        role: l.user.role,
        idAppareil: l.idAppareil,
        versionApp: l.versionApp,
        niveau: l.niveau,
        type: l.type,
        message: l.message,
        contexte: l.contexte,
        survenuLe: l.survenuLe,
        recuLe: l.recuLe,
      })),
      total,
      page,
      limit,
    };
  }

  async resume() {
    const depuis = new Date(Date.now() - 24 * 3600_000);
    const [groupes, enErreur, plantage] = await Promise.all([
      this.prisma.journalMobile.groupBy({ by: ['niveau'], where: { recuLe: { gte: depuis } }, _count: { _all: true } }),
      this.prisma.journalMobile.findMany({
        where: { recuLe: { gte: depuis }, niveau: { in: ['ERREUR', 'PLANTAGE'] } },
        distinct: ['userId'],
        select: { userId: true },
      }),
      this.prisma.journalMobile.findFirst({
        where: { niveau: 'PLANTAGE' },
        orderBy: { survenuLe: 'desc' },
        include: { user: { select: { displayName: true } } },
      }),
    ]);
    const parNiveau = Object.fromEntries(NIVEAUX_JOURNAL.map((n) => [n, 0])) as Record<(typeof NIVEAUX_JOURNAL)[number], number>;
    for (const g of groupes) if (g.niveau in parNiveau) parNiveau[g.niveau as keyof typeof parNiveau] = g._count._all;
    return {
      parNiveau,
      utilisateursEnErreur24h: enErreur.length,
      dernierPlantage: plantage
        ? { survenuLe: plantage.survenuLe, displayName: plantage.user.displayName, message: plantage.message }
        : null,
    };
  }
}
