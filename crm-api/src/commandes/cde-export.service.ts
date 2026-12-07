import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { StatutCommandeApk } from '@crm/database';
import { PrismaService } from '../prisma/prisma.service';
import { contenuCde, EnteteCde, nomFichierCde, verifierCde } from './cde-format';

/** Mise en service de l'export : les commandes validées avant n'ont jamais été à exporter (déjà traitées par l'ancien CRM). */
const JOUR_MINIMAL_DEFAUT = '2026-12-07';
const LOT = 200;
/** Filet de sécurité : l'export part dès la validation (`declencher`), ce passage rattrape les écritures échouées. */
const PERIODE_MS = 60_000;

/** AAAAMMJJ dans le fuseau de Paris (la date de saisie est un instant, pas un jour civil UTC). */
function jourParis(d: Date): string {
  const p = new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' });
  return p.format(d).replace(/-/g, '');
}

/**
 * Export des commandes mobiles VALIDEES vers Minos : un fichier CDE<n°>.txt par commande (format : `cde-format.ts`)
 * déposé dans CDE_EXPORT_DIR (vu depuis le conteneur, ex. /imports/CRMAMINTEST).
 *  - désactivé par défaut : il faut CDE_EXPORT_DIR (absent = aucune écriture). Les commandes validées avant le
 *    2026-12-07 ne sont jamais exportées (CDE_EXPORT_DEPUIS, facultative, peut repousser cette date) ;
 *  - un fichier n'apparaît qu'entièrement écrit (nom temporaire puis renommage) ;
 *  - une commande n'est exportée qu'une fois (`exporteeMinosLe`) ; une commande incomplète (EAN manquant…) est
 *    ignorée et signalée dans le journal, sans bloquer les autres.
 */
@Injectable()
export class CdeExportService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CdeExportService.name);
  private readonly dossier = process.env.CDE_EXPORT_DIR?.trim() || null;
  /** Jour AAAA-MM-JJ (Paris) avant lequel aucune commande n'est exportée : CDE_EXPORT_DEPUIS si valide, sinon le défaut. */
  private readonly depuisJour = (() => {
    const v = process.env.CDE_EXPORT_DEPUIS?.trim();
    if (v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(new Date(`${v}T00:00:00Z`).getTime())) return v;
    return JOUR_MINIMAL_DEFAUT;
  })();
  private minuteur?: NodeJS.Timeout;
  private demarrage?: NodeJS.Timeout;
  private enCours = false;
  private relancer = false;
  private readonly dejaSignalees = new Set<string>();

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    if (!this.dossier) {
      this.logger.log('Export CDE vers Minos désactivé (CDE_EXPORT_DIR absent).');
      return;
    }
    this.logger.log(`Export CDE vers Minos activé : ${this.dossier}, commandes validées depuis le ${this.depuisJour}.`);
    this.demarrage = setTimeout(() => void this.lancer(), 60_000);
    this.demarrage.unref();
    this.minuteur = setInterval(() => void this.lancer(), PERIODE_MS);
    this.minuteur.unref();
  }

  onModuleDestroy() {
    if (this.demarrage) clearTimeout(this.demarrage);
    if (this.minuteur) clearInterval(this.minuteur);
  }

  /** À appeler dès qu'une commande vient d'être validée : export immédiat, sans attendre le passage périodique. */
  declencher(): void {
    if (this.dossier) void this.lancer();
  }

  private async lancer(): Promise<void> {
    // Un passage est déjà en cours : il en refera un tout de suite après, pour ne pas manquer la commande qui vient d'arriver.
    if (this.enCours) {
      this.relancer = true;
      return;
    }
    try {
      do {
        this.relancer = false;
        await this.exporter();
      } while (this.relancer);
    } catch (e) {
      this.logger.error(`Export CDE : passage interrompu (${e instanceof Error ? e.message : 'inconnue'}).`);
    }
  }

  /** Un passage ; retourne le nombre de fichiers déposés. */
  async exporter(): Promise<number> {
    if (!this.dossier || this.enCours) return 0;
    this.enCours = true;
    try {
      await mkdir(this.dossier, { recursive: true });
      const commandes = await this.prisma.commandeApk.findMany({
        where: {
          statut: StatutCommandeApk.VALIDEE,
          exporteeMinosLe: null,
          // Borne large (minuit en heure d'été) ; le jour de Paris exact est revérifié ci-dessous.
          valideeLe: { gte: new Date(`${this.depuisJour}T00:00:00+02:00`) },
          // Les commandes déjà signalées (EAN manquant…) ne doivent pas occuper le lot : elles sont ignorées jusqu'au redémarrage.
          ...(this.dejaSignalees.size > 0 ? { id: { notIn: [...this.dejaSignalees] } } : {}),
        },
        orderBy: { valideeLe: 'asc' },
        take: LOT,
        select: {
          id: true,
          valideeLe: true,
          idCommandeApk: true,
          commentaire: true,
          dateCommande: true,
          nePasLivrerAvant: true,
          client: { select: { eanClient: true, codeAs400: true } },
          lignes: {
            orderBy: { ordre: 'asc' },
            select: { quantite: true, article: { select: { gencode: true } } },
          },
        },
      });

      let deposes = 0;
      for (const c of commandes) {
        if (!c.valideeLe || jourParis(c.valideeLe) < this.depuisJour.replace(/-/g, '')) continue;
        const dateCommande = jourParis(c.dateCommande);
        const entete: EnteteCde = {
          numero: c.idCommandeApk,
          eanClient: c.client.eanClient ?? '',
          codeClientAs400: c.client.codeAs400,
          dateCommande,
          reference: c.commentaire,
          // Pas de date de livraison souhaitée saisie : « ne pas livrer avant » si posée, sinon le jour de commande.
          dateLivraison: c.nePasLivrerAvant ? c.nePasLivrerAvant.toISOString().slice(0, 10).replace(/-/g, '') : dateCommande,
        };
        const lignes = c.lignes.map((l) => ({ eanProduit: l.article.gencode ?? '', quantite: l.quantite }));
        const erreurs = verifierCde(entete, lignes);
        if (erreurs.length > 0) {
          if (!this.dejaSignalees.has(c.id)) {
            this.dejaSignalees.add(c.id);
            this.logger.warn(`Export CDE : commande ${c.idCommandeApk} non exportée (${erreurs.join(' ; ')}).`);
          }
          continue;
        }
        // Réservation AVANT l'écriture (une seule instance gagne) : en cas d'échec d'écriture elle est relâchée ;
        // un arrêt brutal entre les deux laisse la commande réservée sans fichier (signalé par le journal de reprise).
        const reservee = await this.prisma.commandeApk.updateMany({
          where: { id: c.id, exporteeMinosLe: null },
          data: { exporteeMinosLe: new Date() },
        });
        if (reservee.count === 0) continue;
        const nom = nomFichierCde(c.idCommandeApk);
        const temporaire = join(this.dossier, `.${nom}.part`);
        try {
          await writeFile(temporaire, contenuCde(entete, lignes), { encoding: 'latin1', flag: 'w' });
          await rename(temporaire, join(this.dossier, nom));
        } catch (e) {
          await rm(temporaire, { force: true });
          await this.prisma.commandeApk.updateMany({ where: { id: c.id }, data: { exporteeMinosLe: null } });
          this.logger.error(`Export CDE : écriture de ${nom} impossible (${e instanceof Error ? e.message : 'inconnue'}).`);
          continue;
        }
        this.logger.log(`Export CDE : ${nom} déposé (${lignes.length} ligne(s)).`);
        deposes++;
      }
      return deposes;
    } finally {
      this.enCours = false;
    }
  }
}
