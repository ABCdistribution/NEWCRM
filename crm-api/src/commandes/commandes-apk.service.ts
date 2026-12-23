import {
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, StatutCommandeApk } from '@crm/database';
import { PrismaService } from '../prisma/prisma.service';
import { codesRepresentantsDuPerimetre } from '../common/perimetre-codes.util';
import { commandesApkDuDirecteurRegional } from '../common/region-minos.util';
import { MailService } from '../mail/mail.service';
import { LogistiqueService } from '../logistique/logistique.service';
import { CdeExportService } from './cde-export.service';
import { CreateCommandeApkDto } from './dto/create-commande-apk.dto';
import { UpdateCommandeApkDto } from './dto/update-commande-apk.dto';
import { construireMailCommande } from './commande-mail';
import { DonneesBonCommande, genererBonCommandePdf, formatJour, numeroSur15 } from './bon-commande-pdf';
import {
  filtreModifieDepuis,
  lireModifieDepuis,
  selectHorodatageSansSuppression,
  TRI_MODIFIE_DEPUIS,
} from '../common/modifie-depuis';

/** Délai minimal entre deux envois de mail pour une même commande (anti-abus). */
const DELAI_ENTRE_MAILS_MS = 60_000;

/** Jour courant (yyyy-mm-dd) à Paris : référence du « ne pas livrer avant ». */
function aujourdhuiParis(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
}

/** yyyy-mm-dd valide (ex. 2026-02-30 refusé) -> Date UTC minuit pour une colonne DATE. */
function lireJour(valeur: string, champ = 'nePasLivrerAvant'): Date {
  const d = new Date(`${valeur}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== valeur) {
    throw new BadRequestException(`${champ} : date invalide`);
  }
  return d;
}

/** Date de livraison souhaitée : facultative, `null` efface. Un simple souhait : une date déjà passée (commande saisie hors ligne) n'est pas refusée. */
function resoudreSouhaitee(valeur: string | null | undefined): Date | null | undefined {
  if (valeur === undefined || valeur === null) return valeur;
  const date = lireJour(valeur, 'dateLivraisonSouhaitee');
  return date;
}

/**
 * Adresse du promoteur pour la copie du mail : celle de l'annuaire, à défaut `identifiant@domaine` (domaine de
 * l'expéditeur SMTP_FROM) quand l'identifiant a la forme « prénom.nom » ; sinon aucune (compte de test, par exemple).
 */
function adresseMailPromoteur(p: { email: string | null; username: string }): string | null {
  const propre = p.email?.trim();
  if (propre) return propre;
  const domaine = process.env.SMTP_FROM?.match(/@([A-Za-z0-9.-]+)>?\s*$/)?.[1];
  return domaine && /^[a-z]+(?:-[a-z]+)*\.[a-z]+(?:-[a-z]+)*$/.test(p.username) ? `${p.username}@${domaine}` : null;
}

const jourTexte = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

/**
 * Règles du « ne pas livrer avant » : motif obligatoire dès que la date est posée, motif sans date refusé,
 * date non antérieure à aujourd'hui (contrôlée seulement quand la date est fournie). `null` efface les deux.
 */
function resoudreNePasLivrer(
  entree: { nePasLivrerAvant?: string | null; motifNePasLivrerAvant?: string | null },
  actuel: { nePasLivrerAvant: Date | null; motifNePasLivrerAvant: string | null } | null,
): { nePasLivrerAvant?: Date | null; motifNePasLivrerAvant?: string | null } {
  if (entree.nePasLivrerAvant === undefined && entree.motifNePasLivrerAvant === undefined) return {};
  let date: Date | null;
  let motif: string | null;
  if (entree.nePasLivrerAvant === undefined) date = actuel?.nePasLivrerAvant ?? null;
  else if (entree.nePasLivrerAvant === null) date = null;
  else {
    date = lireJour(entree.nePasLivrerAvant);
    if (entree.nePasLivrerAvant < aujourdhuiParis()) {
      throw new BadRequestException("nePasLivrerAvant : la date ne peut pas être antérieure à aujourd'hui");
    }
  }
  if (entree.motifNePasLivrerAvant === undefined) motif = entree.nePasLivrerAvant === null ? null : (actuel?.motifNePasLivrerAvant ?? null);
  else motif = entree.motifNePasLivrerAvant?.trim() || null;
  if (date && !motif) throw new BadRequestException('Un motif est obligatoire quand « ne pas livrer avant » est renseigné');
  if (!date && motif) throw new BadRequestException('Le motif de « ne pas livrer avant » exige une date');
  return { nePasLivrerAvant: date, motifNePasLivrerAvant: motif };
}

/**
 * Condition Prisma de la liste des commandes mobiles (voir `CommandesApkService.findAll` pour la règle de périmètre).
 * `codes` : codes représentants du périmètre pour CHEF_SECTEUR / DIRECTEUR_REGIONAL (`[]` = périmètre vide).
 * Fonction pure, exportée pour être vérifiable sans base.
 */
export function construireWhereApk(
  user: { id: string; role: string; regionId?: string | null },
  query: { clientId?: string; statut?: StatutCommandeApk; search?: string; mes?: '1'; tous?: '1' },
  depuis: Date | undefined,
  codes: string[] | null,
  /** Conditions de recherche supplémentaires (ajoutées au OU de `search`) : réservé à la liste unifiée `GET /commandes/toutes`. */
  rechercheSupplementaire: Prisma.CommandeApkWhereInput[] = [],
): Prisma.CommandeApkWhereInput {
  let perimetre: Prisma.CommandeApkWhereInput = {};
  if (query.mes === '1') {
    // « Mes commandes » : uniquement celles dont l'utilisateur est propriétaire, quel que soit son rôle (un chef de
    // secteur ou un directeur régional qui saisit une commande doit la retrouver, même hors de son périmètre).
    perimetre = { promoteurId: user.id };
  } else if (user.role === 'COMMERCIAL') {
    // Par défaut les siennes ; la bascule « Toutes » est une lecture élargie voulue (décision du 2026-11-10).
    if (query.tous !== '1') perimetre = { promoteurId: user.id };
  } else if (user.role === 'CHEF_SECTEUR' || user.role === 'DIRECTEUR_REGIONAL') {
    // Jamais de repli sur « tout » : sans code de périmètre, aucune commande.
    // Directeur régional : promoteurs de sa région OU magasins rattachés à sa région par Minos (jamais le CS).
    perimetre =
      user.role === 'DIRECTEUR_REGIONAL' && user.regionId
        ? commandesApkDuDirecteurRegional(codes ?? [], user.regionId)
        : codes && codes.length > 0
          ? { promoteur: { idRepr: { in: codes } } }
          : { id: { in: [] } };
  } else if (user.role !== 'ADMIN' && user.role !== 'DIRECTION' && user.role !== 'ADV') {
    // Rôle inattendu (le contrôleur ne devrait pas le laisser passer) : refus par défaut.
    perimetre = { id: { in: [] } };
  }
  const recherche = query.search?.trim();
  return {
    ...filtreModifieDepuis(depuis),
    AND: [perimetre],
    ...(query.clientId ? { clientId: query.clientId } : {}),
    ...(query.statut ? { statut: query.statut } : {}),
    ...(recherche
      ? {
          OR: [
            { idCommandeApk: { contains: recherche, mode: 'insensitive' } },
            { client: { enseigne: { contains: recherche, mode: 'insensitive' } } },
            { client: { ville: { contains: recherche, mode: 'insensitive' } } },
            { client: { codeAs400: { contains: recherche, mode: 'insensitive' } } },
            { promoteur: { displayName: { contains: recherche, mode: 'insensitive' } } },
            ...rechercheSupplementaire,
          ],
        }
      : {}),
  };
}

/**
 * Commande saisie sur l'app mobile, en attente d'intégration ERP.
 * Une commande EN_ATTENTE est un brouillon du promoteur (modifiable, envoyable par mail au client pour validation) :
 * elle n'est jamais exportable vers l'ERP avant d'être VALIDEE (voir la vue SQL v_commandes_apk_a_exporter).
 * Idempotente par `idCommandeApk` : l'outbox mobile peut rejouer sans doublon
 * (même mécanique que les visites, voir VisitesService).
 */
@Injectable()
export class CommandesApkService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
    private readonly logistique: LogistiqueService,
    private readonly cdeExport: CdeExportService,
  ) {}

  /** Les articles de toutes les lignes doivent exister (même contrôle à la création et à la modification). */
  private async verifierArticles(lignes: { articleId: string }[]) {
    const articleIds = [...new Set(lignes.map((l) => l.articleId))];
    const connus = await this.prisma.article.findMany({
      where: { id: { in: articleIds }, deletedAt: null },
      select: { id: true },
    });
    if (connus.length !== articleIds.length) {
      const trouves = new Set(connus.map((a) => a.id));
      const manquant = articleIds.find((id) => !trouves.has(id));
      throw new NotFoundException(`Article ${manquant} introuvable`);
    }
  }

  /** Commande du promoteur connecté, sinon 404 / 403. Les rôles non commerciaux sont déjà écartés par le contrôleur. */
  private async chargerProprietaire(promoteur: { id: string }, id: string) {
    const commande = await this.prisma.commandeApk.findUnique({
      where: { id },
      select: {
        id: true,
        promoteurId: true,
        statut: true,
        emailEnvoyeLe: true,
        emailValidation: true,
        nePasLivrerAvant: true,
        motifNePasLivrerAvant: true,
        dateLivraisonSouhaitee: true,
      },
    });
    if (!commande) throw new NotFoundException(`Commande mobile ${id} introuvable`);
    if (commande.promoteurId !== promoteur.id) {
      throw new ForbiddenException('Cette commande appartient à un autre promoteur');
    }
    return commande;
  }

  private conflitValidee(): ConflictException {
    return new ConflictException(
      'Cette commande est déjà validée : elle ne peut plus être modifiée, envoyée ni supprimée',
    );
  }

  async create(promoteur: { id: string }, dto: CreateCommandeApkDto) {
    const existante = await this.prisma.commandeApk.findUnique({
      where: { idCommandeApk: dto.idCommandeApk },
    });
    if (existante) {
      if (existante.promoteurId !== promoteur.id) {
        throw new ForbiddenException('Cet identifiant de commande appartient à un autre promoteur');
      }
      return {
        id: existante.id,
        idCommandeApk: dto.idCommandeApk,
        statut: existante.statut,
        nePasLivrerAvant: jourTexte(existante.nePasLivrerAvant),
        motifNePasLivrerAvant: existante.motifNePasLivrerAvant,
        dateLivraisonSouhaitee: jourTexte(existante.dateLivraisonSouhaitee),
        dejaSynchronisee: true,
      };
    }

    const client = await this.prisma.client.findFirst({
      where: { id: dto.clientId, deletedAt: null },
    });
    if (!client) throw new NotFoundException(`Magasin ${dto.clientId} introuvable`);

    const livraison = resoudreNePasLivrer(dto, null);
    await this.verifierArticles(dto.lignes);

    const statut = dto.statut ?? StatutCommandeApk.VALIDEE;
    const commande = await this.prisma.commandeApk.create({
      data: {
        idCommandeApk: dto.idCommandeApk,
        promoteurId: promoteur.id,
        clientId: dto.clientId,
        dateCommande: new Date(dto.dateCommande),
        commentaire: dto.commentaire?.trim() || null,
        statut,
        emailValidation: dto.emailValidation?.trim() || null,
        valideeLe: statut === StatutCommandeApk.VALIDEE ? new Date() : null,
        nePasLivrerAvant: livraison.nePasLivrerAvant ?? null,
        motifNePasLivrerAvant: livraison.motifNePasLivrerAvant ?? null,
        dateLivraisonSouhaitee: resoudreSouhaitee(dto.dateLivraisonSouhaitee) ?? null,
        lignes: {
          create: dto.lignes.map((l, i) => ({
            ordre: i + 1,
            articleId: l.articleId,
            quantite: l.quantite,
            prixIndicatif: l.prixIndicatif ?? null,
          })),
        },
      },
    });

    if (commande.statut === StatutCommandeApk.VALIDEE) this.cdeExport.declencher();

    return {
      id: commande.id,
      idCommandeApk: dto.idCommandeApk,
      statut: commande.statut,
      nePasLivrerAvant: jourTexte(commande.nePasLivrerAvant),
      motifNePasLivrerAvant: commande.motifNePasLivrerAvant,
      dateLivraisonSouhaitee: jourTexte(commande.dateLivraisonSouhaitee),
      dejaSynchronisee: false,
    };
  }

  /** Détail d'une commande mobile avec ses lignes (scopé : un commercial ne voit que les siennes). */
  async findOne(
    user: { id: string; role: string; idRepr?: string | null; regionId?: string | null },
    id: string,
  ) {
    // Périmètre : CS / DR = promoteurs de leur périmètre (vide = rien) ; autres rôles autorisés par le contrôleur
    // (ADMIN / DIRECTION / ADV) = tout. Hors périmètre : 404.
    // COMMERCIAL : détail NON restreint, pour rester aligné sur la liste « Toutes » (`tous=1`) et sur le détail ERP
    // (`CommandesService.findOne`) — décision du 2026-11-10 : lecture élargie voulue. Les écritures (update, valider,
    // supprimer, envoyer) restent réservées au propriétaire via `chargerProprietaire`.
    let perimetre: Prisma.CommandeApkWhereInput = {};
    if (user.role === 'COMMERCIAL') {
      perimetre = {};
    } else if (user.role === 'CHEF_SECTEUR' || user.role === 'DIRECTEUR_REGIONAL') {
      const codes = await codesRepresentantsDuPerimetre(this.prisma, {
        id: user.id,
        role: user.role,
        idRepr: user.idRepr ?? null,
        regionId: user.regionId ?? null,
      });
      const duPerimetre: Prisma.CommandeApkWhereInput =
        user.role === 'DIRECTEUR_REGIONAL' && user.regionId
          ? commandesApkDuDirecteurRegional(codes ?? [], user.regionId)
          : codes && codes.length > 0
            ? { promoteur: { idRepr: { in: codes } } }
            : { id: { in: [] } };
      // Ses propres commandes restent lisibles même hors du périmètre (il peut en saisir).
      perimetre = { OR: [duPerimetre, { promoteurId: user.id }] };
    }
    const commande = await this.prisma.commandeApk.findFirst({
      where: { id, ...perimetre },
      select: {
        id: true,
        idCommandeApk: true,
        dateCommande: true,
        commentaire: true,
        statut: true,
        emailValidation: true,
        emailEnvoyeLe: true,
        valideeLe: true,
        numeroMinos: true,
        exporteeMinosLe: true,
        nePasLivrerAvant: true,
        motifNePasLivrerAvant: true,
        dateLivraisonSouhaitee: true,
        client: { select: { id: true, codeAs400: true, enseigne: true, ville: true, niveauClass: true, email: true } },
        promoteur: { select: { id: true, displayName: true } },
        lignes: {
          orderBy: { ordre: 'asc' },
          select: {
            ordre: true,
            quantite: true,
            prixIndicatif: true,
            article: { select: { id: true, codeAs400: true, libelle: true, gencode: true, pcb: true } },
          },
        },
      },
    });
    if (!commande) throw new NotFoundException(`Commande mobile ${id} introuvable`);

    // « Intégrée » n'a de sens que pour une commande validée.
    const erp =
      commande.statut === StatutCommandeApk.VALIDEE
        ? await this.prisma.commande.findFirst({
            where: { idCommandeApk: commande.idCommandeApk },
            select: { id: true, numero: true },
          })
        : null;

    return {
      ...commande,
      nePasLivrerAvant: jourTexte(commande.nePasLivrerAvant),
      dateLivraisonSouhaitee: jourTexte(commande.dateLivraisonSouhaitee),
      integree: erp !== null,
      numeroErp: erp?.numero ?? null,
      totalIndicatif: commande.lignes.reduce(
        (s, l) => s + l.quantite * Number(l.prixIndicatif ?? 0),
        0,
      ),
    };
  }

  /**
   * Commandes mobiles dans le périmètre de l'appelant :
   *  - COMMERCIAL : les siennes par défaut (comportement de l'app mobile) ; `tous=1` lève la restriction (lecture) ;
   *  - CHEF_SECTEUR / DIRECTEUR_REGIONAL : toujours bornés aux promoteurs de leur périmètre (mêmes codes représentants
   *    que `GET /commandes?mes=1`, `tous` sans effet) ; périmètre vide = aucune commande ;
   *  - ADMIN / DIRECTION / ADV : tout.
   */
  async findAll(
    user: { id: string; role: string; idRepr?: string | null; regionId?: string | null },
    query: {
      page?: number;
      limit?: number;
      clientId?: string;
      statut?: StatutCommandeApk;
      modifieDepuis?: string;
      search?: string;
      mes?: '1';
      tous?: '1';
    },
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    // Synchro incrémentale : commandes mobiles modifiées depuis l'instant donné (pas de suppression logique ici).
    const depuis = lireModifieDepuis(query.modifieDepuis);
    const codes =
      user.role === 'CHEF_SECTEUR' || user.role === 'DIRECTEUR_REGIONAL'
        ? await codesRepresentantsDuPerimetre(this.prisma, {
            id: user.id,
            role: user.role,
            idRepr: user.idRepr ?? null,
            regionId: user.regionId ?? null,
          })
        : null;
    const where = construireWhereApk(user, query, depuis, codes);

    const [rows, total] = await Promise.all([
      this.prisma.commandeApk.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: depuis ? TRI_MODIFIE_DEPUIS : { dateCommande: 'desc' },
        select: {
          id: true,
          idCommandeApk: true,
          dateCommande: true,
          commentaire: true,
          statut: true,
          emailValidation: true,
          emailEnvoyeLe: true,
          valideeLe: true,
          nePasLivrerAvant: true,
          motifNePasLivrerAvant: true,
          dateLivraisonSouhaitee: true,
          ...selectHorodatageSansSuppression(depuis),
          client: { select: { id: true, codeAs400: true, enseigne: true, ville: true, niveauClass: true } },
          promoteur: { select: { id: true, displayName: true } },
          lignes: { select: { quantite: true, prixIndicatif: true } },
        },
      }),
      this.prisma.commandeApk.count({ where }),
    ]);

    // Une commande mobile est « intégrée » quand l'import Minos a ramené une
    // commande ERP portant son IDCRM — aucun statut à maintenir, on croise.
    // Seules les commandes VALIDEES peuvent l'être.
    const validees = rows.filter((r) => r.statut === StatutCommandeApk.VALIDEE);
    const commandesErp = validees.length
      ? await this.prisma.commande.findMany({
          where: { idCommandeApk: { in: validees.map((r) => r.idCommandeApk) } },
          select: { id: true, numero: true, idCommandeApk: true },
        })
      : [];
    const erpParIdApk = new Map<string, { id: string; numero: string }>();
    for (const c of commandesErp) {
      if (c.idCommandeApk && !erpParIdApk.has(c.idCommandeApk)) {
        erpParIdApk.set(c.idCommandeApk, { id: c.id, numero: c.numero });
      }
    }

    // Livraisons DeliveryFlow des commandes mobiles intégrées (via le numéro de la commande ERP) : une seule requête.
    const livraisons = await this.logistique.livraisonsParNumeros([...erpParIdApk.values()].map((c) => c.numero));
    const livraisonDe = (r: { statut: StatutCommandeApk; idCommandeApk: string }) => {
      const erp = r.statut === StatutCommandeApk.VALIDEE ? erpParIdApk.get(r.idCommandeApk) : undefined;
      return (erp && livraisons.get(erp.numero)) || null;
    };

    return {
      data: rows.map(({ lignes, ...r }) => ({
        ...r,
        livraison: livraisonDe(r),
        nePasLivrerAvant: jourTexte(r.nePasLivrerAvant),
        dateLivraisonSouhaitee: jourTexte(r.dateLivraisonSouhaitee),
        integree: r.statut === StatutCommandeApk.VALIDEE && erpParIdApk.has(r.idCommandeApk),
        // Commande ERP portant le même idCommandeApk (lien vers /commandes/[id] côté web), null tant que non intégrée.
        commandeErp: r.statut === StatutCommandeApk.VALIDEE ? (erpParIdApk.get(r.idCommandeApk) ?? null) : null,
        nbLignes: lignes.length,
        totalIndicatif: lignes.reduce((s, l) => s + l.quantite * Number(l.prixIndicatif ?? 0), 0),
      })),
      total,
      page,
      limit,
    };
  }

  /** Modifie une commande EN_ATTENTE (lignes remplacées si fournies). 409 si elle est déjà validée. */
  async update(promoteur: { id: string; role: string }, id: string, dto: UpdateCommandeApkDto) {
    const commande = await this.chargerProprietaire(promoteur, id);
    if (commande.statut !== StatutCommandeApk.EN_ATTENTE) throw this.conflitValidee();
    const livraison = resoudreNePasLivrer(dto, commande);
    if (dto.lignes) await this.verifierArticles(dto.lignes);

    await this.prisma.$transaction(async (tx) => {
      // Garde atomique : si la commande a été validée entre-temps, rien n'est modifié.
      const maj = await tx.commandeApk.updateMany({
        where: { id, promoteurId: promoteur.id, statut: StatutCommandeApk.EN_ATTENTE },
        data: {
          updatedAt: new Date(),
          ...(dto.dateCommande !== undefined ? { dateCommande: new Date(dto.dateCommande) } : {}),
          ...(dto.commentaire !== undefined ? { commentaire: dto.commentaire?.trim() || null } : {}),
          ...(dto.emailValidation !== undefined ? { emailValidation: dto.emailValidation?.trim() || null } : {}),
          ...livraison,
          ...(dto.dateLivraisonSouhaitee !== undefined ? { dateLivraisonSouhaitee: resoudreSouhaitee(dto.dateLivraisonSouhaitee) } : {}),
        },
      });
      if (maj.count === 0) throw this.conflitValidee();
      if (dto.lignes) {
        await tx.commandeApkLigne.deleteMany({ where: { commandeApkId: id } });
        await tx.commandeApkLigne.createMany({
          data: dto.lignes.map((l, i) => ({
            commandeApkId: id,
            ordre: i + 1,
            articleId: l.articleId,
            quantite: l.quantite,
            prixIndicatif: l.prixIndicatif ?? null,
          })),
        });
      }
    });

    return this.findOne(promoteur, id);
  }

  /** Valide une commande EN_ATTENTE. Idempotent : déjà validée, on renvoie l'état sans erreur. */
  async valider(promoteur: { id: string; role: string }, id: string) {
    const commande = await this.chargerProprietaire(promoteur, id);
    // Une commande envoyée par mail attend la confirmation du client : l'une ou l'autre voie, jamais les deux
    // (sinon la commande partirait à Minos sans que le client l'ait confirmée).
    if (commande.statut === StatutCommandeApk.EN_ATTENTE && commande.emailEnvoyeLe) {
      throw new ConflictException(
        'Cette commande a été envoyée par mail au client : elle attend sa confirmation et ne peut pas être validée directement',
      );
    }
    await this.prisma.commandeApk.updateMany({
      where: { id, promoteurId: promoteur.id, statut: StatutCommandeApk.EN_ATTENTE },
      data: { statut: StatutCommandeApk.VALIDEE, valideeLe: new Date(), updatedAt: new Date() },
    });
    this.cdeExport.declencher();
    return this.findOne(promoteur, id);
  }

  /** Supprime une commande EN_ATTENTE (jamais transmise à l'ERP). Interdit si validée. */
  async remove(promoteur: { id: string }, id: string) {
    const commande = await this.chargerProprietaire(promoteur, id);
    if (commande.statut !== StatutCommandeApk.EN_ATTENTE) throw this.conflitValidee();
    await this.prisma.$transaction(async (tx) => {
      await tx.commandeApkLigne.deleteMany({ where: { commandeApkId: id } });
      const r = await tx.commandeApk.deleteMany({
        where: { id, promoteurId: promoteur.id, statut: StatutCommandeApk.EN_ATTENTE },
      });
      if (r.count === 0) throw this.conflitValidee(); // annule aussi la suppression des lignes
    });
    return { id, supprimee: true };
  }

  /**
   * Envoie la commande EN_ATTENTE par mail au client. La commande reste EN_ATTENTE (le promoteur peut encore la
   * modifier). 503 sans SMTP, 429 si un mail est déjà parti il y a moins d'une minute.
   */
  async envoyerMail(promoteur: { id: string; role: string }, id: string, email: string) {
    const commande = await this.chargerProprietaire(promoteur, id);
    if (commande.statut !== StatutCommandeApk.EN_ATTENTE) throw this.conflitValidee();
    this.mail.exigerConfiguration();

    // Réservation atomique de l'envoi : deux clics simultanés ne partent pas deux fois.
    const maintenant = new Date();
    const reserve = await this.prisma.commandeApk.updateMany({
      where: {
        id,
        promoteurId: promoteur.id,
        statut: StatutCommandeApk.EN_ATTENTE,
        OR: [
          { emailEnvoyeLe: null },
          { emailEnvoyeLe: { lt: new Date(maintenant.getTime() - DELAI_ENTRE_MAILS_MS) } },
        ],
      },
      data: { emailValidation: email.trim(), emailEnvoyeLe: maintenant, updatedAt: maintenant },
    });
    if (reserve.count === 0) {
      throw new HttpException(
        "Un mail vient déjà d'être envoyé pour cette commande : patientez une minute avant de recommencer",
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    try {
      const bon = await this.construireBon(id, true);
      const adressePromoteur = adresseMailPromoteur(bon.detail.promoteur);
      const nomFichier = `ABC_BDC_${formatJour(new Date()).replace(/\//g, '-')}_${bon.numeroBrut}.pdf`;
      await this.mail.envoyer({
        to: email.trim(),
        // Copie au promoteur, qui reçoit aussi les réponses du client (adresse de l'annuaire, sinon prénom.nom@domaine).
        cc: adressePromoteur ?? undefined,
        replyTo: adressePromoteur ?? undefined,
        nomExpediteur: bon.detail.promoteur.displayName,
        ...construireMailCommande(bon.detail),
        pieces: [{ filename: nomFichier, content: await genererBonCommandePdf(bon.donnees), contentType: 'application/pdf' }],
      });
    } catch (e) {
      // Échec : on rend la main (état précédent) pour que le promoteur puisse réessayer tout de suite.
      await this.prisma.commandeApk.updateMany({
        where: { id },
        data: { emailValidation: commande.emailValidation, emailEnvoyeLe: commande.emailEnvoyeLe },
      });
      throw e;
    }

    return this.findOne(promoteur, id);
  }

  /**
   * Données du bon de commande (mail et PDF). `attribuerNumero` : tire le numéro de commande ABC dans la séquence
   * des commandes du nouveau CRM s'il n'existe pas encore (une seule fois, c'est aussi le numéro Minos).
   */
  private async construireBon(id: string, attribuerNumero: boolean) {
    if (attribuerNumero) {
      await this.prisma.$queryRaw(Prisma.sql`
        UPDATE commandes_apk SET "numeroMinos" = nextval('commande_apk_numero_minos_seq')
        WHERE id = ${id}::uuid AND "numeroMinos" IS NULL`);
    }
    const detail = await this.prisma.commandeApk.findUniqueOrThrow({
      where: { id },
      select: {
        idCommandeApk: true,
        numeroMinos: true,
        dateCommande: true,
        commentaire: true,
        nePasLivrerAvant: true,
        motifNePasLivrerAvant: true,
        dateLivraisonSouhaitee: true,
        promoteur: { select: { displayName: true, email: true, username: true } },
        client: {
          select: {
            enseigne: true,
            ville: true,
            codeAs400: true,
            adresse1: true,
            adresse2: true,
            adresse3: true,
            codePostal: true,
          },
        },
        lignes: {
          orderBy: { ordre: 'asc' },
          select: {
            quantite: true,
            prixIndicatif: true,
            article: { select: { codeAs400: true, libelle: true, pcb: true, gencode: true } },
          },
        },
      },
    });
    const numeroBrut = detail.numeroMinos ?? 0;
    const livraison = [detail.dateLivraisonSouhaitee, detail.nePasLivrerAvant].filter((d): d is Date => d !== null).sort((a, b) => b.getTime() - a.getTime())[0] ?? new Date(detail.dateCommande.getTime() + 7 * 86_400_000);
    const donnees: DonneesBonCommande = {
      numero: numeroSur15(numeroBrut),
      date: detail.dateCommande,
      dateLivraison: livraison,
      promoteur: detail.promoteur.displayName,
      referenceClient: detail.commentaire?.trim() ? detail.commentaire.trim().slice(0, 40) : null,
      client: {
        code: detail.client.codeAs400 ?? '',
        enseigne: detail.client.enseigne ?? '',
        adresse1: detail.client.adresse1,
        adresse2: detail.client.adresse2,
        adresse3: detail.client.adresse3,
        codePostal: detail.client.codePostal,
        ville: detail.client.ville,
      },
      lignes: detail.lignes.map((l) => ({
        code: l.article.codeAs400 ?? '',
        designation: l.article.libelle ?? '',
        pcb: l.article.pcb,
        quantite: l.quantite,
        ean: l.article.gencode,
      })),
    };
    return { detail, donnees, numeroBrut };
  }

  /** PDF du bon de commande d'une commande mobile (mêmes règles de lecture que le détail : 404 hors périmètre). */
  async bonCommandePdf(
    user: { id: string; role: string; idRepr?: string | null; regionId?: string | null },
    id: string,
  ): Promise<{ nom: string; contenu: Buffer }> {
    await this.findOne(user, id);
    const bon = await this.construireBon(id, false);
    return {
      nom: `ABC_BDC_${formatJour(bon.donnees.date).replace(/\//g, '-')}_${bon.numeroBrut || bon.detail.idCommandeApk}.pdf`,
      contenu: await genererBonCommandePdf(bon.donnees),
    };
  }

  /** Suppression par un ADMIN, sans condition de statut ni de propriétaire. Retourne si la commande était déjà partie chez Minos. */
  async supprimerParAdmin(id: string) {
    const commande = await this.prisma.commandeApk.findUnique({
      where: { id },
      select: { exporteeMinosLe: true, numeroMinos: true },
    });
    if (!commande) throw new NotFoundException('Commande introuvable');
    await this.prisma.$transaction([
      this.prisma.commandeApkLigne.deleteMany({ where: { commandeApkId: id } }),
      this.prisma.commandeApk.delete({ where: { id } }),
    ]);
    return {
      id,
      supprimee: true,
      exporteeMinos: commande.exporteeMinosLe !== null,
      numeroMinos: commande.numeroMinos,
    };
  }
}
