import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';
import { PrismaService } from '../prisma/prisma.service';
import { parseFixedWidth } from './fixed-width-parser';
import { clientFieldSpec } from './mappings/client.mapping';
import { clientRowSchema, toMinosClientData } from './mappings/client.schema';
import { articleFieldSpec } from './mappings/article.mapping';
import { articleRowSchema, toMinosArticleData } from './mappings/article.schema';
import { centraleFieldSpec } from './mappings/centrale.mapping';
import { centraleRowSchema } from './mappings/centrale.schema';
import { tarifFieldSpec } from './mappings/tarif.mapping';
import { assurerSecteursRegionMinos, secteurCodeDepuisRegionMinos } from '../common/region-minos.util';
import { parsePrix, tarifRowSchema } from './mappings/tarif.schema';

interface MinosJobData {
  logId: string;
  filePath: string;
}

/** Type d'import à plat (upsert par codeAs400) — l'arborescence ARB reste à part. */
type TypeImport = 'client' | 'article';

/**
 * Worker BullMQ d'import Minos.
 * Optimisé : streaming ligne par ligne, validation Zod, upsert par lots.
 * L'upsert ne met à jour QUE les champs Minos → les champs CRM ne sont jamais écrasés
 * (fin du vidage/réinsertion nocturne du legacy).
 */
@Processor('minos-import')
export class MinosImportProcessor extends WorkerHost {
  private readonly logger = new Logger(MinosImportProcessor.name);
  private readonly batchSize = 500;

  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async process(job: Job<MinosJobData>): Promise<{ total: number; ok: number; failed: number }> {
    // L'arborescence d'achat (ARB) a sa propre logique hiérarchique.
    if (job.name === 'centrale') return this.processCentrales(job);
    if (job.name === 'tarif') return this.processTarifs(job);
    if (job.name === 'parametre') return this.processParametres(job);
    const { logId, filePath } = job.data;
    await this.prisma.erpImportLog.update({
      where: { id: logId },
      data: { status: 'PROCESSING', startedAt: new Date() },
    });

    // Le nom du job (« client » / « article ») sélectionne le mapping et la table cible.
    const type = (job.name as TypeImport) === 'article' ? 'article' : 'client';

    let total = 0;
    let ok = 0;
    let failed = 0;
    const errors: string[] = [];
    // Classification des articles : codes Minos (CDMARQ, FAMSTA, FAMILL) résolus vers les tables alimentées par l'import PAR.
    // Tant que PAR n'a pas été importé, les tables sont vides et les rattachements sont laissés tels quels.
    const idParCode = async (lire: () => Promise<{ id: string; code: string }[]>) =>
      new Map((await lire()).map((r) => [r.code, r.id]));
    const marques = type === 'article' ? await idParCode(() => this.prisma.marque.findMany({ select: { id: true, code: true } })) : new Map<string, string>();
    const gammes = type === 'article' ? await idParCode(() => this.prisma.gamme.findMany({ select: { id: true, code: true } })) : new Map<string, string>();
    const familles = type === 'article' ? await idParCode(() => this.prisma.famille.findMany({ select: { id: true, code: true } })) : new Map<string, string>();
    type DonneesArticle = ReturnType<typeof toMinosArticleData> & { marqueId?: string; gammeId?: string; familleId?: string };
    type DonneesClient = ReturnType<typeof toMinosClientData> & { secteurId?: string };
    // Rattachement région : code_region Minos -> secteur AD (voir region-minos.util.ts). Secteurs manquants créés (idempotent).
    const secteursParCode = type === 'client' ? await assurerSecteursRegionMinos(this.prisma) : new Map<string, string>();
    const rattaches = new Map<string, number>();
    const ignoresRegion = new Map<string, number>();
    // Clients dont le secteur existant n'est pas un secteur AD régional : le secteur régional Minos n'est PAS posé.
    let ignoresSecteurExistant = 0;
    const idsSecteursRegionaux = new Set(secteursParCode.values());
    let batch: (DonneesClient | DonneesArticle)[] = [];

    const flush = async (): Promise<void> => {
      if (batch.length === 0) return;
      const rows = batch;
      batch = [];
      // Upsert par codeAs400 : les champs Minos uniquement — les champs CRM
      // (actif, niveauClass, stock, détails…) ne sont jamais écrasés.
      if (type === 'article') {
        await this.prisma.$transaction(
          (rows as DonneesArticle[]).map((data) =>
            this.prisma.article.upsert({
              where: { codeAs400: data.codeAs400 },
              create: data,
              update: data,
            }),
          ),
        );
      } else {
        // Le secteur régional n'est posé que si secteurId est NULL ou déjà un secteur AD régional (corrigeable si le
        // code région Minos change) ; un secteur existant d'une autre nature n'est jamais remplacé.
        const aRattacher = (rows as DonneesClient[]).filter((d) => d.secteurId).map((d) => d.codeAs400);
        const existants = aRattacher.length
          ? await this.prisma.client.findMany({
              where: { codeAs400: { in: aRattacher }, secteurId: { not: null } },
              select: { codeAs400: true, secteurId: true },
            })
          : [];
        const protegesParCode = new Set(
          existants.filter((c) => c.secteurId && !idsSecteursRegionaux.has(c.secteurId)).map((c) => c.codeAs400),
        );
        const lignes = (rows as DonneesClient[]).map((d) => {
          if (d.secteurId && protegesParCode.has(d.codeAs400)) {
            ignoresSecteurExistant++;
            this.logger.debug(`Client ${d.codeAs400} : secteur existant non régional conservé (secteur régional Minos non posé).`);
            const { secteurId: _ignore, ...sans } = d;
            return sans;
          }
          return d;
        });
        await this.prisma.$transaction(
          lignes.map((data) =>
            this.prisma.client.upsert({
              where: { codeAs400: data.codeAs400 },
              create: data,
              update: data,
            }),
          ),
        );
      }
    };

    try {
      // AS400 : fichiers encodés en latin1 (ISO-8859-1) — accents français corrects.
      const rl = createInterface({
        input: createReadStream(filePath, { encoding: 'latin1' }),
        crlfDelay: Infinity,
      });

      for await (const line of rl) {
        if (line.trim().length === 0) continue;
        total++;
        if (type === 'article') {
          const raw = parseFixedWidth(line, articleFieldSpec);
          const parsed = articleRowSchema.safeParse(raw);
          if (!parsed.success) {
            failed++;
            if (errors.length < 50) {
              errors.push(`L${total}: ${parsed.error.issues[0]?.message ?? 'ligne invalide'}`);
            }
            continue;
          }
          const marqueId = marques.get((parsed.data.codeMarque ?? '').trim());
          const gammeId = gammes.get((parsed.data.gamme ?? '').trim());
          const familleId = familles.get((parsed.data.codeFamille ?? '').trim());
          batch.push({
            ...toMinosArticleData(parsed.data),
            ...(marqueId ? { marqueId } : {}),
            ...(gammeId ? { gammeId } : {}),
            ...(familleId ? { familleId } : {}),
          });
        } else {
          const raw = parseFixedWidth(line, clientFieldSpec);
          const parsed = clientRowSchema.safeParse(raw);
          if (!parsed.success) {
            failed++;
            if (errors.length < 50) {
              errors.push(`L${total}: ${parsed.error.issues[0]?.message ?? 'ligne invalide'}`);
            }
            continue;
          }
          // Source Minos connue : elle fait foi. Code inconnu / ambigu / vide : secteurId laissé tel quel.
          const secteurCode = secteurCodeDepuisRegionMinos(parsed.data.codeRegion);
          const secteurId = secteurCode ? secteursParCode.get(secteurCode) : undefined;
          if (secteurCode && secteurId) rattaches.set(secteurCode, (rattaches.get(secteurCode) ?? 0) + 1);
          else {
            const brut = (parsed.data.codeRegion ?? '').trim() || '(vide)';
            ignoresRegion.set(brut, (ignoresRegion.get(brut) ?? 0) + 1);
          }
          batch.push({ ...toMinosClientData(parsed.data), ...(secteurId ? { secteurId } : {}) });
        }
        ok++;
        if (batch.length >= this.batchSize) await flush();
        if (total % 5000 === 0) await job.updateProgress(total);
      }
      await flush();
    } catch (err) {
      await this.prisma.erpImportLog.update({
        where: { id: logId },
        data: {
          status: 'FAILED',
          rowsTotal: total,
          rowsOk: ok,
          rowsFailed: failed,
          finishedAt: new Date(),
          errorMessage: (err as Error).message,
        },
      });
      throw err;
    }

    const status = ok === 0 && failed > 0 ? 'FAILED' : 'SUCCESS';
    await this.prisma.erpImportLog.update({
      where: { id: logId },
      data: {
        status,
        rowsTotal: total,
        rowsOk: ok,
        rowsFailed: failed,
        finishedAt: new Date(),
        errorMessage: errors.length ? errors.join('\n') : null,
      },
    });
    this.logger.log(`Import ${logId} terminé : ${ok}/${total} OK, ${failed} échec(s)`);
    if (type === 'client') {
      const fmt = (m: Map<string, number>) => [...m].sort().map(([k, n]) => `${k}=${n}`).join(', ') || 'aucun';
      this.logger.log(
        `Import ${logId} rattachement régions : ${[...rattaches.values()].reduce((a, b) => a + b, 0)} client(s) rattaché(s) (${fmt(rattaches)}) ; ` +
          `${[...ignoresRegion.values()].reduce((a, b) => a + b, 0)} ignoré(s) par code région inconnu (${fmt(ignoresRegion)}).`,
      );
      if (ignoresSecteurExistant > 0) {
        this.logger.warn(
          `Import ${logId} : ${ignoresSecteurExistant} client(s) ignoré(s) pour le rattachement région car leur secteur existant n'est pas un secteur AD régional (conservé tel quel).`,
        );
      }
    }
    return { total, ok, failed };
  }

  /**
   * Import PAR : tables de codes Minos. Seules trois tables sont reprises (rattachement vérifié sur le fichier ART :
   * 100 % des articles y retrouvent leur code) : CMAR → marques, FAMS → gammes, FAMA → familles. Upsert par code ;
   * rien n'est supprimé. Les autres tables (FAMB, FAMI, LIBM, REPR, TVA, unités…) sont ignorées.
   */
  private async processParametres(job: Job<MinosJobData>): Promise<{ total: number; ok: number; failed: number }> {
    const { logId, filePath } = job.data;
    await this.prisma.erpImportLog.update({
      where: { id: logId },
      data: { status: 'PROCESSING', startedAt: new Date() },
    });

    const cibles = { CMAR: 'marque', FAMS: 'gamme', FAMA: 'famille' } as const;
    const lignes: { table: keyof typeof cibles; code: string; nom: string }[] = [];
    let total = 0;
    let failed = 0;
    try {
      const rl = createInterface({ input: createReadStream(filePath, { encoding: 'latin1' }), crlfDelay: Infinity });
      for await (const line of rl) {
        if (line.trim().length === 0) continue;
        total++;
        const table = line.slice(0, 10).trim();
        if (!(table in cibles)) continue;
        const code = line.slice(10, 20).trim();
        const nom = line.slice(20, 50).trim();
        // « ***** Non définie » : valeur vide Minos, sans intérêt.
        if (!code || /^\*+$/.test(code)) continue;
        if (!nom) {
          failed++;
          continue;
        }
        lignes.push({ table: table as keyof typeof cibles, code, nom });
      }

      for (const [table, cible] of Object.entries(cibles)) {
        const parTable = lignes.filter((l) => l.table === table);
        for (let i = 0; i < parTable.length; i += 200) {
          const lot = parTable.slice(i, i + 200);
          await this.prisma.$transaction(
            lot.map((l) =>
              cible === 'marque'
                ? this.prisma.marque.upsert({ where: { code: l.code }, create: { code: l.code, nom: l.nom }, update: { nom: l.nom } })
                : cible === 'gamme'
                  ? this.prisma.gamme.upsert({ where: { code: l.code }, create: { code: l.code, nom: l.nom }, update: { nom: l.nom } })
                  : this.prisma.famille.upsert({ where: { code: l.code }, create: { code: l.code, nom: l.nom }, update: { nom: l.nom } }),
            ),
          );
        }
      }
    } catch (err) {
      await this.prisma.erpImportLog.update({
        where: { id: logId },
        data: { status: 'FAILED', rowsTotal: total, rowsOk: lignes.length, rowsFailed: failed, finishedAt: new Date(), errorMessage: (err as Error).message },
      });
      throw err;
    }

    await this.prisma.erpImportLog.update({
      where: { id: logId },
      data: {
        status: lignes.length === 0 ? 'FAILED' : 'SUCCESS',
        rowsTotal: total,
        rowsOk: lignes.length,
        rowsFailed: failed,
        finishedAt: new Date(),
        errorMessage: lignes.length === 0 ? 'aucune marque, gamme ou famille trouvée dans le fichier' : null,
      },
    });
    this.logger.log(`Import PAR ${logId} terminé : ${lignes.length} code(s) repris sur ${total} ligne(s).`);
    return { total, ok: lignes.length, failed };
  }

  /**
   * Import TAR : un tarif par couple (article, code tarif), upsert sur l'index unique. Seuls les articles déjà présents
   * sont concernés (les autres lignes sont comptées en échec « article inconnu », sans bloquer l'import). Un tarif
   * absent du fichier n'est jamais supprimé ; un tarif supprimé logiquement qui revient dans le fichier est réactivé.
   */
  private async processTarifs(job: Job<MinosJobData>): Promise<{ total: number; ok: number; failed: number }> {
    const { logId, filePath } = job.data;
    await this.prisma.erpImportLog.update({
      where: { id: logId },
      data: { status: 'PROCESSING', startedAt: new Date() },
    });

    let total = 0;
    let ok = 0;
    let failed = 0;
    const errors: string[] = [];
    const lignes: { code: string; codeTarif: string; montant: string }[] = [];

    try {
      const rl = createInterface({ input: createReadStream(filePath, { encoding: 'latin1' }), crlfDelay: Infinity });
      for await (const line of rl) {
        if (line.trim().length === 0) continue;
        total++;
        const parsed = tarifRowSchema.safeParse(parseFixedWidth(line, tarifFieldSpec));
        const montant = parsed.success ? parsePrix(parsed.data.prix) : null;
        if (!parsed.success || !montant || !parsed.data.codeTarif) {
          failed++;
          if (errors.length < 50) errors.push(`L${total}: ${parsed.success ? 'prix ou code tarif manquant' : (parsed.error.issues[0]?.message ?? 'ligne invalide')}`);
          continue;
        }
        lignes.push({ code: parsed.data.codeArticle, codeTarif: parsed.data.codeTarif, montant });
      }

      const TAILLE = 1000;
      for (let i = 0; i < lignes.length; i += TAILLE) {
        const lot = lignes.slice(i, i + TAILLE);
        const codes = lot.map((l) => l.code);
        const codesTarif = lot.map((l) => l.codeTarif);
        const montants = lot.map((l) => l.montant);
        const nb = await this.prisma.$executeRaw`
          INSERT INTO "tarifs" ("id", "articleId", "codeTarif", "montant", "updatedAt")
          SELECT gen_random_uuid(), a."id", v.ct, v.m::numeric, now()
          FROM unnest(${codes}::text[], ${codesTarif}::text[], ${montants}::text[]) AS v(c, ct, m)
          JOIN "articles" a ON a."codeAs400" = v.c
          ON CONFLICT ("articleId", "codeTarif") DO UPDATE
            SET "montant" = EXCLUDED."montant", "updatedAt" = now(), "deletedAt" = NULL
            WHERE "tarifs"."montant" <> EXCLUDED."montant" OR "tarifs"."deletedAt" IS NOT NULL`;
        const connus = await this.prisma.article.count({ where: { codeAs400: { in: codes } } });
        ok += connus;
        failed += lot.length - connus;
        if (nb < 0) throw new Error('mise à jour des tarifs invalide');
        if (lot.length - connus > 0 && errors.length < 50) errors.push(`${lot.length - connus} article(s) inconnu(s) dans le lot ${i / TAILLE + 1}`);
      }
    } catch (err) {
      await this.prisma.erpImportLog.update({
        where: { id: logId },
        data: { status: 'FAILED', rowsTotal: total, rowsOk: ok, rowsFailed: failed, finishedAt: new Date(), errorMessage: (err as Error).message },
      });
      throw err;
    }

    await this.prisma.erpImportLog.update({
      where: { id: logId },
      data: {
        status: ok === 0 ? 'FAILED' : 'SUCCESS',
        rowsTotal: total,
        rowsOk: ok,
        rowsFailed: failed,
        finishedAt: new Date(),
        errorMessage: errors.length ? errors.join('\n') : null,
      },
    });
    this.logger.log(`Import TAR ${logId} terminé : ${ok}/${total} tarifs sur articles connus, ${failed} ignoré(s)`);
    return { total, ok, failed };
  }

  /**
   * Import ARB : construit l'arbre centrale → sous-centrale → sous-sous-centrale
   * (auto-référencé, le parent du 1er vu fait foi) et rattache chaque client à sa
   * feuille. Porté du script CLI import-centrales.cjs.
   */
  private async processCentrales(job: Job<MinosJobData>): Promise<{ total: number; ok: number; failed: number }> {
    const { logId, filePath } = job.data;
    await this.prisma.erpImportLog.update({
      where: { id: logId },
      data: { status: 'PROCESSING', startedAt: new Date() },
    });

    const cleanCode = (v?: string): string | null => {
      const t = v?.trim();
      return !t || /^0+$/.test(t) || /^\*+$/.test(t) ? null : t;
    };

    const cache = new Map<string, string>(); // code -> id
    const ensureCentrale = async (code?: string, nom?: string, parentId?: string | null): Promise<string | null> => {
      const c = cleanCode(code);
      if (!c) return null;
      const existant = cache.get(c);
      if (existant) return existant;
      const rec = await this.prisma.centrale.upsert({
        where: { code: c },
        create: { code: c, nom: nom?.trim() || c, parentId: parentId ?? null },
        update: { nom: nom?.trim() || c }, // le parent du premier passage fait foi
      });
      cache.set(c, rec.id);
      return rec.id;
    };

    let total = 0;
    let ok = 0;
    let failed = 0;
    let lies = 0;
    let introuvables = 0;
    const errors: string[] = [];
    let batch: { codeAs400: string; centraleId: string }[] = [];

    const flush = async (): Promise<void> => {
      if (batch.length === 0) return;
      const rows = batch;
      batch = [];
      const results = await this.prisma.$transaction(
        rows.map((r) =>
          this.prisma.client.updateMany({ where: { codeAs400: r.codeAs400 }, data: { centraleId: r.centraleId } }),
        ),
      );
      for (const res of results) {
        if (res.count > 0) lies++;
        else introuvables++;
      }
    };

    try {
      const rl = createInterface({
        input: createReadStream(filePath, { encoding: 'latin1' }),
        crlfDelay: Infinity,
      });
      for await (const line of rl) {
        if (line.trim().length === 0) continue;
        total++;
        const parsed = centraleRowSchema.safeParse(parseFixedWidth(line, centraleFieldSpec));
        if (!parsed.success) {
          failed++;
          if (errors.length < 50) errors.push(`L${total}: ${parsed.error.issues[0]?.message ?? 'ligne invalide'}`);
          continue;
        }
        const row = parsed.data;
        const centraleId = await ensureCentrale(row.codeCentrale, row.nomCentrale, null);
        const sCentraleId = await ensureCentrale(row.codeSCentrale, row.nomSCentrale, centraleId);
        const ssCentraleId = await ensureCentrale(row.codeSsCentrale, row.nomSsCentrale, sCentraleId);
        ok++;
        const feuilleId = ssCentraleId ?? sCentraleId ?? centraleId;
        if (feuilleId) {
          batch.push({ codeAs400: row.codeClient, centraleId: feuilleId });
          if (batch.length >= this.batchSize) await flush();
        }
        if (total % 5000 === 0) await job.updateProgress(total);
      }
      await flush();
    } catch (err) {
      await this.prisma.erpImportLog.update({
        where: { id: logId },
        data: {
          status: 'FAILED',
          rowsTotal: total,
          rowsOk: ok,
          rowsFailed: failed,
          finishedAt: new Date(),
          errorMessage: (err as Error).message,
        },
      });
      throw err;
    }

    const status = ok === 0 && failed > 0 ? 'FAILED' : 'SUCCESS';
    await this.prisma.erpImportLog.update({
      where: { id: logId },
      data: {
        status,
        rowsTotal: total,
        rowsOk: ok,
        rowsFailed: failed,
        finishedAt: new Date(),
        errorMessage: errors.length ? errors.join('\n') : null,
      },
    });
    this.logger.log(
      `Import ARB ${logId} terminé : ${ok}/${total} OK, ${failed} échec(s) — ` +
        `${cache.size} centrales, ${lies} clients rattachés, ${introuvables} introuvables`,
    );
    return { total, ok, failed };
  }
}
