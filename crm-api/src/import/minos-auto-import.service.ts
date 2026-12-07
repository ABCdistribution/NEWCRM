import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ImportService } from './import.service';

const PERIODE_MS = 30 * 60_000;
const ATTENTE_MAX_MS = 15 * 60_000;
/** Un fichier plus petit est considéré comme cassé ou en cours de copie. */
const TAILLE_MIN = 1024;
/** Un fichier modifié depuis moins de 2 minutes est peut-être encore en cours d'écriture. */
const AGE_MIN_MS = 2 * 60_000;

/** Ordre imposé : l'arborescence d'achat (ARB) rattache des clients, qui doivent donc exister. */
const TYPES = [
  { prefixe: 'CLI_', lancer: (s: ImportService, f: string) => s.enqueueClients(f) },
  { prefixe: 'ART_', lancer: (s: ImportService, f: string) => s.enqueueArticles(f) },
  { prefixe: 'ARB_', lancer: (s: ImportService, f: string) => s.enqueueCentrales(f) },
] as const;

/**
 * Import automatique des fichiers Minos CLI_*, ART_* et ARB_* depuis un dossier (MINOS_AUTO_IMPORT_DIR, vu depuis le
 * conteneur, ex. /imports/dump_ref_as400 alimenté par scripts/sync-as400-prod.sh).
 *  - désactivé par défaut : sans MINOS_AUTO_IMPORT_DIR, aucune lecture ;
 *  - pour chaque type, seul le fichier le plus récent est pris, et seulement s'il n'a pas déjà été importé
 *    (journal des imports, par nom de fichier) ;
 *  - les types sont traités l'un après l'autre (CLI, ART, ARB) ; si l'un échoue, la suite est abandonnée ;
 *  - mêmes règles que l'import manuel : upsert par code AS400, champs Minos seulement, rien n'est supprimé.
 */
@Injectable()
export class MinosAutoImportService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MinosAutoImportService.name);
  private readonly dossier = process.env.MINOS_AUTO_IMPORT_DIR?.trim() || null;
  private minuteur?: NodeJS.Timeout;
  private demarrage?: NodeJS.Timeout;
  private enCours = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly imports: ImportService,
  ) {}

  onModuleInit() {
    if (!this.dossier) {
      this.logger.log('Import automatique Minos désactivé (MINOS_AUTO_IMPORT_DIR absent).');
      return;
    }
    this.logger.log(`Import automatique Minos activé : ${this.dossier} (CLI, ART, ARB), contrôle toutes les 30 minutes.`);
    this.demarrage = setTimeout(() => void this.lancer(), 120_000);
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
      this.logger.error(`Import automatique Minos : passage interrompu (${e instanceof Error ? e.message : 'inconnue'}).`);
    }
  }

  /** Un passage ; retourne le nombre de fichiers importés. */
  async importer(): Promise<number> {
    if (!this.dossier || this.enCours) return 0;
    this.enCours = true;
    try {
      const noms = await readdir(this.dossier);
      let importes = 0;
      for (const type of TYPES) {
        const fichier = await this.dernierFichier(noms, type.prefixe);
        if (!fichier) continue;
        const dejaFait = await this.prisma.erpImportLog.findFirst({
          where: { fileName: fichier.nom, status: { in: ['PENDING', 'PROCESSING', 'SUCCESS'] } },
          select: { id: true },
        });
        if (dejaFait) continue;

        this.logger.log(`Import automatique Minos : ${fichier.nom} (${Math.round(fichier.taille / 1024)} Ko).`);
        const { logId } = await type.lancer(this.imports, fichier.chemin);
        const statut = await this.attendre(logId);
        if (statut !== 'SUCCESS') {
          this.logger.error(`Import automatique Minos : ${fichier.nom} terminé en statut ${statut}, la suite est abandonnée.`);
          return importes;
        }
        importes++;
      }
      return importes;
    } finally {
      this.enCours = false;
    }
  }

  /** Fichier le plus récent d'un type (le nom porte la date et l'heure : AAAAMMJJ_HHMMSS…), prêt à être lu. */
  private async dernierFichier(noms: string[], prefixe: string) {
    const nom = noms
      .filter((n) => n.toUpperCase().startsWith(prefixe) && /\.txt$/i.test(n))
      .sort()
      .pop();
    if (!nom) return null;
    const chemin = join(this.dossier as string, nom);
    const s = await stat(chemin);
    if (!s.isFile() || s.size < TAILLE_MIN || Date.now() - s.mtimeMs < AGE_MIN_MS) return null;
    return { nom, chemin, taille: s.size };
  }

  private async attendre(logId: string): Promise<string> {
    const limite = Date.now() + ATTENTE_MAX_MS;
    while (Date.now() < limite) {
      await new Promise((r) => setTimeout(r, 5_000));
      const log = await this.prisma.erpImportLog.findUnique({ where: { id: logId }, select: { status: true } });
      if (log && (log.status === 'SUCCESS' || log.status === 'FAILED')) return log.status;
    }
    return 'EXPIRE';
  }
}
