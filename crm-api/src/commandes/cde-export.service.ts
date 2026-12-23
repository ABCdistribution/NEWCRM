import { link, mkdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma, StatutCommandeApk } from '@crm/database';
import { PrismaService } from '../prisma/prisma.service';
import { contenuCde, EnteteCde, nomFichierCde, verifierCde } from './cde-format';

/** Mise en service de l'export : les commandes validées avant n'ont jamais été à exporter (déjà traitées par l'ancien CRM). */
const JOUR_MINIMAL_DEFAUT = '2026-12-07';
const LOT = 200;
/** Filet de sécurité : l'export part dès la validation (`declencher`), ce passage rattrape les écritures échouées. */
const PERIODE_MS = 60_000;
/** Tentatives de numéro quand un fichier du même nom est déjà dans le dépôt partagé (jamais écrasé). */
const ESSAIS_NUMERO = 5;

/** AAAAMMJJ dans le fuseau de Paris (la date de saisie est un instant, pas un jour civil UTC). */
function jourParis(d: Date): string {
  const p = new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' });
  return p.format(d).replace(/-/g, '');
}

/**
 * Dernière date « ne pas livrer avant » exportable à l'instant `d` : le prochain jour ouvré (Paris, samedi et dimanche
 * sautés ; les jours fériés ne sont pas connus). Une commande consignée part ainsi la veille ouvrée de sa date.
 */
export function limiteConsigne(d: Date): Date {
  const s = jourParis(d);
  const jour = new Date(Date.UTC(Number(s.slice(0, 4)), Number(s.slice(4, 6)) - 1, Number(s.slice(6))));
  do jour.setUTCDate(jour.getUTCDate() + 1);
  while (jour.getUTCDay() === 0 || jour.getUTCDay() === 6);
  return jour;
}

/**
 * Export des commandes mobiles VALIDEES vers Minos : un fichier CDE<n°>.txt par commande (format : `cde-format.ts`)
 * déposé dans CDE_EXPORT_DIR (vu depuis le conteneur, ex. /imports/CRMAMINTEST).
 *  - « ne pas livrer avant » : la commande attend dans le CRM et n'est déposée que la veille ouvrée de cette date ;
 *  - désactivé par défaut : il faut CDE_EXPORT_DIR (absent = aucune écriture). Les commandes validées avant le
 *    2026-12-07 ne sont jamais exportées (CDE_EXPORT_DEPUIS, facultative, peut repousser cette date) ;
 *  - un fichier n'apparaît qu'entièrement écrit (nom temporaire puis renommage) ;
 *  - numérotation : le dépôt est PARTAGÉ avec l'ancien CRM (CDE + auto-incrément, ~134 000 au 2026-12-17). Le nouveau CRM
 *    n'utilise jamais `idCommandeApk` (alphanumérique côté mobile) mais `numeroMinos`, tiré de la séquence
 *    `commande_apk_numero_minos_seq` (8 000 001 à 8 999 999), plage disjointe de celle de l'ancien CRM ;
 *  - garde-fou : un fichier existant n'est jamais écrasé (lien dur exclusif, sinon vérification + renommage). S'il existe
 *    déjà, un nouveau numéro est tiré (journal en avertissement) ; sans succès, la commande est marquée en erreur
 *    (`exportMinosErreur`) et laissée à l'équipe ;
 *  - une commande n'est exportée qu'une fois (`exporteeMinosLe`) ; une commande incomplète (EAN manquant…) est
 *    ignorée et signalée dans le journal, sans bloquer les autres.
 */
@Injectable()
export class CdeExportService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CdeExportService.name);
  private readonly dossier = process.env.CDE_EXPORT_DIR?.trim() || null;
  /** Identifiants dont les commandes ne sont jamais exportées. */
  private get exclus(): string[] {
    return (process.env.CDE_EXPORT_EXCLUS ?? '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
  }

  /** Délai (ms) entre la validation d'une commande et son dépôt pour Minos : CDE_EXPORT_DELAI_MIN, 60 min par défaut. */
  private get delaiMs(): number {
    const v = Number(process.env.CDE_EXPORT_DELAI_MIN?.trim());
    return (Number.isFinite(v) && v >= 0 && process.env.CDE_EXPORT_DELAI_MIN?.trim() ? v : 60) * 60_000;
  }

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

  /** Tire le prochain numéro de la séquence réservée et le pose sur la commande (une seule fois : `numeroMinos` nul requis). */
  private async attribuerNumero(id: string): Promise<number> {
    const lignes = await this.prisma.$queryRaw<{ numeroMinos: number }[]>(Prisma.sql`
      UPDATE commandes_apk SET "numeroMinos" = nextval('commande_apk_numero_minos_seq')
      WHERE id = ${id}::uuid AND "numeroMinos" IS NULL
      RETURNING "numeroMinos"`);
    if (lignes.length > 0) return lignes[0].numeroMinos;
    const c = await this.prisma.commandeApk.findUniqueOrThrow({ where: { id }, select: { numeroMinos: true } });
    if (!c.numeroMinos) throw new Error('numéro Minos non attribué');
    return c.numeroMinos;
  }

  /**
   * Dépose `nom` sans jamais écraser un fichier existant ; false si le nom est déjà pris.
   * Fichier complet écrit sous un nom temporaire, puis `link` (échoue en EEXIST, atomique). Si le système de fichiers
   * n'accepte pas les liens durs (partage réseau), repli : vérification d'absence puis renommage.
   */
  private async deposerSansEcraser(nom: string, contenu: string): Promise<boolean> {
    const final = join(this.dossier!, nom);
    const temporaire = join(this.dossier!, `.${nom}.part`);
    try {
      await writeFile(temporaire, contenu, { encoding: 'latin1', flag: 'w' });
      try {
        await link(temporaire, final);
        await rm(temporaire, { force: true });
        return true;
      } catch (e) {
        const code = (e as NodeJS.ErrnoException).code;
        if (code === 'EEXIST') return false;
        // Tout autre échec de link (EPERM, EACCES, EINVAL, ENOENT, partage CIFS/NFS…) : repli stat puis rename.
        // Si le dépôt est réellement inaccessible, rename échouera à son tour et l'erreur remontera.
      }
      if (await stat(final).then(() => true, () => false)) return false;
      await rename(temporaire, final);
      return true;
    } finally {
      await rm(temporaire, { force: true });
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
          // Une commande envoyée par mail au client suit son propre circuit (confirmation du client) : jamais exportée.
          emailEnvoyeLe: null,
          // « Ne pas livrer avant » : la commande attend la veille ouvrée de sa date.
          OR: [{ nePasLivrerAvant: null }, { nePasLivrerAvant: { lte: limiteConsigne(new Date()) } }],
          // Comptes de test : leurs commandes ne descendent jamais à Minos (CDE_EXPORT_EXCLUS = identifiants séparés par des virgules).
          ...(this.exclus.length > 0 ? { promoteur: { username: { notIn: this.exclus } } } : {}),
          // Borne large (minuit en heure d'été) ; le jour de Paris exact est revérifié ci-dessous.
          // Délai temporaire (phase de test) : une commande n'est déposée qu'après CDE_EXPORT_DELAI_MIN minutes (60 par défaut ; 0 = aucun délai).
          valideeLe: {
            gte: new Date(`${this.depuisJour}T00:00:00+02:00`),
            lte: new Date(Date.now() - this.delaiMs),
          },
          // Les commandes déjà signalées (EAN manquant…) ne doivent pas occuper le lot : elles sont ignorées jusqu'au redémarrage.
          ...(this.dejaSignalees.size > 0 ? { id: { notIn: [...this.dejaSignalees] } } : {}),
        },
        orderBy: { valideeLe: 'asc' },
        take: LOT,
        select: {
          id: true,
          valideeLe: true,
          idCommandeApk: true,
          numeroMinos: true,
          commentaire: true,
          dateCommande: true,
          nePasLivrerAvant: true,
          dateLivraisonSouhaitee: true,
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
          numero: c.numeroMinos ? String(c.numeroMinos) : '0',
          eanClient: c.client.eanClient ?? '',
          codeClientAs400: c.client.codeAs400,
          dateCommande,
          reference: c.commentaire,
          // La plus tardive de la date souhaitée et de « ne pas livrer avant » ; aucune des deux : le jour de commande.
          dateLivraison: dateLivraisonMinos(c.dateLivraisonSouhaitee, c.nePasLivrerAvant, dateCommande),
        };
        const lignes = c.lignes.map((l) => ({ eanProduit: l.article.gencode ?? '', quantite: l.quantite }));
        const erreurs = verifierCde(entete, lignes);
        if (erreurs.length > 0) {
          if (!this.dejaSignalees.has(c.id)) {
            this.dejaSignalees.add(c.id);
            this.logger.warn(`Export CDE : commande ${c.idCommandeApk} non exportée (${erreurs.join(' ; ')}).`);
            await this.prisma.commandeApk.updateMany({ where: { id: c.id }, data: { exportMinosErreur: erreurs.join(' ; ').slice(0, 500) } });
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
        let nom = '';
        let depose = false;
        let numero = c.numeroMinos;
        try {
          for (let essai = 0; essai < ESSAIS_NUMERO && !depose; essai++) {
            if (!numero) numero = await this.attribuerNumero(c.id);
            entete.numero = String(numero);
            nom = nomFichierCde(entete.numero);
            depose = await this.deposerSansEcraser(nom, contenuCde(entete, lignes));
            if (!depose) {
              this.logger.warn(`Export CDE : ${nom} existe déjà dans le dépôt (non écrasé), nouveau numéro pour la commande ${c.idCommandeApk}.`);
              // Le numéro pris est libéré de la commande ; la séquence ne le redonnera jamais.
              await this.prisma.commandeApk.updateMany({ where: { id: c.id }, data: { numeroMinos: null } });
              numero = null;
            }
          }
        } catch (e) {
          // Message court sans chemin ni secret : seul le code d'erreur système est conservé.
          const codeErr = (e as NodeJS.ErrnoException)?.code;
          const msg = `écriture dans le dépôt Minos impossible${codeErr ? ` (${codeErr})` : ''} : à vérifier avec l'équipe technique`.slice(0, 500);
          // Signalée une fois : sans cela la commande serait retentée chaque minute sans fin.
          this.dejaSignalees.add(c.id);
          await this.prisma.commandeApk.updateMany({ where: { id: c.id }, data: { exporteeMinosLe: null, exportMinosErreur: msg } });
          this.logger.error(`Export CDE : écriture de ${nom || 'la commande ' + c.idCommandeApk} impossible (${e instanceof Error ? e.message : 'inconnue'}).`);
          continue;
        }
        if (!depose) {
          // Ne pas relâcher la réservation : sans cela la commande serait retentée chaque minute dans un dépôt qui la refuse.
          this.dejaSignalees.add(c.id);
          const msg = `fichier déjà présent dans le dépôt après ${ESSAIS_NUMERO} numéros : à vérifier avec l'équipe Minos`;
          await this.prisma.commandeApk.updateMany({ where: { id: c.id }, data: { exporteeMinosLe: null, exportMinosErreur: msg } });
          this.logger.error(`Export CDE : commande ${c.idCommandeApk} non exportée (${msg}).`);
          continue;
        }
        await this.prisma.commandeApk.updateMany({ where: { id: c.id }, data: { exportMinosErreur: null } });
        this.logger.log(`Export CDE : ${nom} déposé (${lignes.length} ligne(s)).`);
        deposes++;
      }
      return deposes;
    } finally {
      this.enCours = false;
    }
  }
}

/** Date de livraison du fichier Minos (AAAAMMJJ) : la plus tardive des deux dates saisies, sinon `parDefaut`. */
function dateLivraisonMinos(souhaitee: Date | null, pasAvant: Date | null, parDefaut: string): string {
  const dates = [souhaitee, pasAvant].filter((d): d is Date => d !== null);
  if (dates.length === 0) return parDefaut;
  const retenue = dates.reduce((a, b) => (b > a ? b : a));
  return retenue.toISOString().slice(0, 10).replace(/-/g, '');
}
