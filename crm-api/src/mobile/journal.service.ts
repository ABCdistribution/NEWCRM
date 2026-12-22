import { HttpException, HttpStatus, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { JournalMobileDto } from './dto/journal-mobile.dto';
import { assainirContexte, assainirMessage, bornerDate } from './journal.utils';

const MAX_EVENEMENTS_PAR_HEURE = 1000;
const FENETRE_MS = 3600_000;
const RETENTION_JOURS = 30;
const PURGE_MS = 24 * 3600_000;

@Injectable()
export class JournalMobileService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(JournalMobileService.name);
  private readonly compteurs = new Map<string, { debut: number; n: number }>();
  private minuteur?: NodeJS.Timeout;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    // Purge quotidienne (premier passage 1 minute après le démarrage) ; unref : ne retient pas le processus.
    const lancer = () => void this.purger();
    setTimeout(lancer, 60_000).unref();
    this.minuteur = setInterval(lancer, PURGE_MS);
    this.minuteur.unref();
  }

  onModuleDestroy() {
    if (this.minuteur) clearInterval(this.minuteur);
  }

  async purger() {
    try {
      const limite = new Date(Date.now() - RETENTION_JOURS * 24 * 3600_000);
      const { count } = await this.prisma.journalMobile.deleteMany({ where: { recuLe: { lt: limite } } });
      if (count > 0) this.logger.log(`Journal mobile : ${count} entrée(s) de plus de ${RETENTION_JOURS} jours purgée(s)`);
    } catch (e) {
      this.logger.warn(`Purge du journal mobile échouée : ${(e as Error).message}`);
    }
  }

  private verifierQuota(userId: string, n: number) {
    const now = Date.now();
    for (const [k, v] of this.compteurs) if (now - v.debut >= FENETRE_MS) this.compteurs.delete(k);
    const c = this.compteurs.get(userId) ?? { debut: now, n: 0 };
    if (c.n + n > MAX_EVENEMENTS_PAR_HEURE) {
      throw new HttpException('Trop d\'événements de journal envoyés (limite : 1000 par heure)', HttpStatus.TOO_MANY_REQUESTS);
    }
    c.n += n;
    this.compteurs.set(userId, c);
  }

  /** Enregistre un lot d'événements pour l'utilisateur du JWT. Idempotent sur (userId, idApk). */
  async enregistrer(userId: string, dto: JournalMobileDto) {
    this.verifierQuota(userId, dto.evenements.length);
    const maintenant = new Date();
    const res = await this.prisma.journalMobile.createMany({
      skipDuplicates: true,
      data: dto.evenements.map((e) => ({
        userId,
        idAppareil: dto.idAppareil,
        versionApp: dto.versionApp.slice(0, 32),
        idApk: e.idApk,
        niveau: e.niveau,
        type: e.type.slice(0, 40),
        message: assainirMessage(e.message),
        // Json? Prisma : null JS interdit, on omet la clé
        ...(() => {
          const c = assainirContexte(e.contexte);
          return c ? { contexte: c as object } : {};
        })(),
        survenuLe: bornerDate(e.survenuLe, maintenant),
      })),
    });
    return { recus: res.count };
  }
}
