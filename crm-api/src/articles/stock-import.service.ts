import { stat, readFile } from 'node:fs/promises';
import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { lireStockXlsx } from './stock-xlsx';

/** En dessous, le fichier est considéré comme cassé (il compte ~24 700 lignes) : aucun stock n'est modifié. */
const MIN_LIGNES = 1_000;
/** Part minimale des articles du CRM retrouvés dans le fichier ; sinon fichier suspect, rien n'est modifié. */
const MIN_COUVERTURE = 0.5;
const PERIODE_MS = 30 * 60_000;

/**
 * Mise à jour du stock disponible des articles (`Article.stock`) depuis INTERFACE_STOCK_DISPO_CRM.xlsx, déposé sur ce
 * serveur par la synchro du dump AS400 (`scripts/sync-as400-prod.sh`).
 *  - désactivé par défaut : il faut STOCK_IMPORT_FICHIER (chemin vu depuis le conteneur) ; absent = aucune lecture ;
 *  - le fichier est relu quand sa date de modification change (contrôle toutes les 30 minutes) ;
 *  - seuls les articles DÉJÀ présents dans le CRM sont mis à jour (aucune création) et seulement si le stock change ;
 *  - garde-fous : fichier trop court ou couvrant trop peu d'articles du CRM → rien n'est modifié.
 */
@Injectable()
export class StockImportService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(StockImportService.name);
  private readonly fichier = process.env.STOCK_IMPORT_FICHIER?.trim() || null;
  private minuteur?: NodeJS.Timeout;
  private demarrage?: NodeJS.Timeout;
  private dernierMtime = 0;
  private enCours = false;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    if (!this.fichier) {
      this.logger.log('Import du stock disponible désactivé (STOCK_IMPORT_FICHIER absent).');
      return;
    }
    this.logger.log(`Import du stock disponible activé : ${this.fichier}.`);
    this.demarrage = setTimeout(() => void this.lancer(), 90_000);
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
      await this.importer();
    } catch (e) {
      this.logger.error(`Import du stock : échec (${e instanceof Error ? e.message : 'inconnue'}), aucun stock modifié.`);
    }
  }

  /** Un passage ; retourne le nombre d'articles dont le stock a changé (null = fichier inchangé ou passage en cours). */
  async importer(): Promise<number | null> {
    if (!this.fichier || this.enCours) return null;
    this.enCours = true;
    try {
      const mtime = (await stat(this.fichier)).mtimeMs;
      if (mtime === this.dernierMtime) return null;

      const { stocks, invalides } = lireStockXlsx(await readFile(this.fichier));
      if (stocks.size < MIN_LIGNES) throw new Error(`fichier suspect : ${stocks.size} article(s) seulement`);

      const articles = await this.prisma.article.findMany({ select: { codeAs400: true } });
      const presents = articles.filter((a) => stocks.has(a.codeAs400));
      if (articles.length > 0 && presents.length / articles.length < MIN_COUVERTURE) {
        throw new Error(`fichier suspect : ${presents.length}/${articles.length} articles du CRM retrouvés`);
      }

      const codes = presents.map((a) => a.codeAs400);
      const valeurs = codes.map((c) => stocks.get(c) as number);
      // `updatedAt` est mis à jour pour que la synchro incrémentale des mobiles reprenne les articles dont le stock change.
      const modifies = await this.prisma.$executeRaw`
        UPDATE "articles" a SET "stock" = v.s, "updatedAt" = now()
        FROM unnest(${codes}::text[], ${valeurs}::int[]) AS v(c, s)
        WHERE a."codeAs400" = v.c AND a."stock" <> v.s`;

      this.dernierMtime = mtime;
      this.logger.log(
        `Import du stock : ${stocks.size} ligne(s) lue(s) (${invalides} ignorée(s)), ${presents.length} article(s) du CRM, ${modifies} modifié(s).`,
      );
      return modifies;
    } finally {
      this.enCours = false;
    }
  }
}
