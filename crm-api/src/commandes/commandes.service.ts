import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@crm/database';
import { PrismaService } from '../prisma/prisma.service';
import { idReprVariants } from '../common/id-repr.util';
import { codesRepresentantsDuPerimetre } from '../common/perimetre-codes.util';
import { SANS_WEB_NI_SAV } from '../common/commandes-appli.util';
import { commandesDuDirecteurRegional } from '../common/region-minos.util';
import { QueryCommandesDto } from './dto/query-commandes.dto';
import {
  filtreModifieDepuis,
  lireModifieDepuis,
  selectHorodatageSansSuppression,
  TRI_MODIFIE_DEPUIS,
} from '../common/modifie-depuis';
import { UpdateLivraisonDto } from './dto/update-livraison.dto';
import { LogistiqueService } from '../logistique/logistique.service';

@Injectable()
export class CommandesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly logistique: LogistiqueService,
  ) {}

  /**
   * Condition Prisma de la liste des commandes ERP (périmètre, filtres, recherche), partagée par `findAll` et par la
   * liste unifiée (`CommandesToutesService`). `mine` : code du promoteur quand la liste est restreinte à ses commandes.
   */
  async construireWhere(
    query: Pick<QueryCommandesDto, 'tous' | 'mes' | 'modifieDepuis' | 'dateDepuis' | 'annulees' | 'livraison' | 'origine' | 'search'>,
    user?: { id?: string; role: string; idRepr: string | null; regionId?: string | null },
  ) {
    // Périmètre : un promoteur relié à un code représentant ne voit que SES commandes, sauf bascule « Toutes »
    // (tous=1). Les autres rôles voient tout, sauf demande « Mes commandes » (mes=1 : leur périmètre, même règle que
    // les clients et la recherche). `codes` : null = pas de restriction, [] = aucune commande.
    const lever = query.tous === '1';
    let codes: string[] | null = null;
    if (!lever) {
      if (user?.role === 'COMMERCIAL') {
        // Sans code représentant : périmètre VIDE, jamais la vue globale.
        codes = user.idRepr ? idReprVariants(user.idRepr) : [];
      } else if (query.mes === '1' && user?.id) {
        codes = await codesRepresentantsDuPerimetre(this.prisma, {
          id: user.id,
          role: user.role,
          idRepr: user.idRepr,
          regionId: user.regionId ?? null,
        });
      }
    }
    const drAvecRegion = !lever && query.mes === '1' && user?.role === 'DIRECTEUR_REGIONAL' && !!user.regionId;
    const mine = codes !== null && user?.role === 'COMMERCIAL' && user.idRepr ? user.idRepr : null;
    // Synchro incrémentale : commandes modifiées depuis l'instant donné (pas de suppression logique sur ce modèle).
    const depuis = lireModifieDepuis(query.modifieDepuis);

    const where: Prisma.CommandeWhereInput = {
      ...filtreModifieDepuis(depuis),
      // Équivalence AD (« 68 ») ↔ Minos (« 068 ») gérée à la comparaison.
      ...(codes && !drAvecRegion ? (codes.length === 0 ? { id: { in: [] } } : { idRepr: { in: codes } }) : {}),
      // Directeur régional : promoteurs de sa région OU magasins rattachés à sa région par Minos.
      ...(codes && drAvecRegion ? { AND: [commandesDuDirecteurRegional(codes, user!.regionId!)] } : {}),
      ...(query.dateDepuis ? { dateCommande: { gte: new Date(query.dateDepuis) } } : {}),
      ...(query.annulees === 'true' ? { dateAnnulation: { not: null } } : {}),
      ...(query.livraison ? { statutLivraison: query.livraison } : {}),
      // Origine provisoire : Appli = saisie mobile (idCommandeApk), EDI = import ERP.
      ...(query.origine === 'appli' ? { idCommandeApk: { not: null } } : {}),
      ...(query.origine === 'edi' ? { idCommandeApk: null } : {}),
      ...(query.search
        ? {
            OR: [
              { numero: { contains: query.search, mode: 'insensitive' } },
              { raisonSocialeCmd: { contains: query.search, mode: 'insensitive' } },
              { client: { enseigne: { contains: query.search, mode: 'insensitive' } } },
              { client: { codeAs400: { contains: query.search, mode: 'insensitive' } } },
            ],
          }
        : {}),
    };
    return { where, depuis, mine };
  }

  async findAll(
    query: QueryCommandesDto,
    user?: { id?: string; role: string; idRepr: string | null; regionId?: string | null },
    appli = false,
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const { where: whereBase, depuis, mine } = await this.construireWhere(query, user);
    // `AND` à part : le périmètre et la recherche occupent déjà `AND` / `OR`.
    const where: Prisma.CommandeWhereInput = appli ? { AND: [whereBase, SANS_WEB_NI_SAV] } : whereBase;

    const [rows, total] = await Promise.all([
      this.prisma.commande.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: depuis ? TRI_MODIFIE_DEPUIS : [{ dateCommande: 'desc' }, { numero: 'desc' }],
        select: {
          id: true,
          numero: true,
          typeCmd: true,
          dateCommande: true,
          dateAnnulation: true,
          statutLivraison: true,
          dateExpedition: true,
          dateLivraison: true,
          transporteur: true,
          noSuivi: true,
          raisonSocialeCmd: true,
          idRepr: true,
          idCommandeApk: true,
          ...selectHorodatageSansSuppression(depuis),
          client: { select: { id: true, codeAs400: true, enseigne: true, niveauClass: true } },
        },
      }),
      this.prisma.commande.count({ where }),
    ]);

    // Totaux et nombre de lignes agrégés en une requête pour la page courante.
    const ids = rows.map((r) => r.id);
    const sums = ids.length
      ? await this.prisma.commandeLigne.groupBy({
          by: ['commandeId'],
          where: { commandeId: { in: ids } },
          _sum: { montant: true },
          _count: { _all: true },
        })
      : [];
    const byId = new Map(sums.map((s) => [s.commandeId, s]));

    // Auteur de chaque commande : l'utilisateur dont le code représentant correspond (comparaison sur les variantes
    // d'écriture « 68 » / « 068 »), pour les écrans d'activité par promoteur de l'app mobile.
    const codesAuteurs = [...new Set(rows.map((r) => r.idRepr?.trim()).filter((c): c is string => !!c))];
    const variantes = codesAuteurs.flatMap((c) => idReprVariants(c));
    const auteurs = variantes.length
      ? await this.prisma.user.findMany({
          where: { idRepr: { in: variantes } },
          select: { id: true, displayName: true, idRepr: true },
        })
      : [];
    const auteurParCode = new Map<string, { id: string; displayName: string }>();
    for (const u of auteurs) {
      for (const v of idReprVariants(u.idRepr!.trim())) auteurParCode.set(v, { id: u.id, displayName: u.displayName });
    }

    // Livraisons DeliveryFlow : une seule requête pour toute la page (jamais d'appel par ligne).
    const livraisons = await this.logistique.livraisonsParNumeros(rows.map((r) => r.numero));

    return {
      data: rows.map(({ idCommandeApk, ...r }) => ({
        ...r,
        livraison: livraisons.get(r.numero) ?? null,
        auteur: (r.idRepr && auteurParCode.get(r.idRepr.trim())) || null,
        viaMobile: idCommandeApk !== null,
        annulee: r.dateAnnulation !== null,
        nbLignes: byId.get(r.id)?._count._all ?? 0,
        total: Number(byId.get(r.id)?._sum.montant ?? 0),
      })),
      total,
      page,
      limit,
      scope: mine ? { type: 'mine' as const, idRepr: mine } : { type: 'global' as const, idRepr: null },
    };
  }

  async findOne(
    id: string,
    user: { id: string; role: string; idRepr: string | null; regionId?: string | null },
  ) {
    // Périmètre : null = pas de restriction (ADMIN / DIRECTION / ADV / MARKETING), [] = rien. Hors périmètre : 404.
    // Exception COMMERCIAL : pas de restriction sur le DÉTAIL, par cohérence avec la liste où un promoteur peut
    // afficher « Toutes » les commandes (tous=1, décision de visibilité du 2026-11-10, docs/BACKLOG.md).
    // CHEF_SECTEUR et DIRECTEUR_REGIONAL restent bornés à leur périmètre.
    const codes =
      user.role === 'COMMERCIAL'
        ? null
        : await codesRepresentantsDuPerimetre(this.prisma, {
            id: user.id,
            role: user.role,
            idRepr: user.idRepr,
            regionId: user.regionId ?? null,
          });
    const drAvecRegion = user.role === 'DIRECTEUR_REGIONAL' && !!user.regionId;
    if (codes !== null && codes.length === 0 && !drAvecRegion) {
      throw new NotFoundException(`Commande ${id} introuvable`);
    }
    const commande = await this.prisma.commande.findFirst({
      where: {
        id,
        // Directeur régional : promoteurs de sa région OU magasins rattachés à sa région par Minos.
        ...(codes && drAvecRegion
          ? commandesDuDirecteurRegional(codes, user.regionId!)
          : codes
            ? { idRepr: { in: codes } }
            : {}),
      },
      select: {
        id: true,
        numero: true,
        typeCmd: true,
        dateCommande: true,
        dateAnnulation: true,
        statutLivraison: true,
        dateExpedition: true,
        dateLivraison: true,
        transporteur: true,
        noSuivi: true,
        commentaireLivraison: true,
        raisonSocialeCmd: true,
        idRepr: true,
        idCommandeApk: true,
        client: { select: { id: true, codeAs400: true, enseigne: true, ville: true, niveauClass: true } },
        lignes: {
          orderBy: { noLigne: 'asc' },
          select: {
            id: true,
            noLigne: true,
            libelleArticle: true,
            quantite: true,
            montant: true,
            article: { select: { id: true, codeAs400: true, libelle: true } },
          },
        },
      },
    });
    if (!commande) {
      throw new NotFoundException(`Commande ${id} introuvable`);
    }
    // Auteur : l'utilisateur dont le code représentant correspond (variantes « 68 » / « 068 »).
    const variantes = commande.idRepr?.trim() ? idReprVariants(commande.idRepr.trim()) : [];
    const auteur = variantes.length
      ? await this.prisma.user.findFirst({
          where: { idRepr: { in: variantes } },
          select: { id: true, displayName: true },
        })
      : null;
    return {
      ...commande,
      // `livraison` (résumé + fraîcheur, null sans OL liée), `livraisons` (détail par OL, 50 au plus), `livraisonsTotal`.
      ...(await this.logistique.livraisonsDeLaCommande(commande.numero)),
      auteur,
      viaMobile: commande.idCommandeApk !== null,
      annulee: commande.dateAnnulation !== null,
      total: commande.lignes.reduce((s, l) => s + Number(l.montant), 0),
    };
  }

  /**
   * Met à jour le suivi de livraison (ADV). Un passage à EXPEDIEE pose la
   * date d'expédition si absente ; LIVREE / LIVREE_PARTIELLE posent la date
   * de livraison si absente. Refusé sur une commande annulée.
   */
  async updateLivraison(id: string, dto: UpdateLivraisonDto) {
    const commande = await this.prisma.commande.findUnique({
      where: { id },
      select: { id: true, dateAnnulation: true, dateExpedition: true, dateLivraison: true },
    });
    if (!commande) throw new NotFoundException(`Commande ${id} introuvable`);
    if (commande.dateAnnulation) {
      throw new BadRequestException('Commande annulée : le suivi de livraison est sans objet.');
    }

    const statut = dto.statutLivraison;
    return this.prisma.commande.update({
      where: { id },
      data: {
        ...(statut !== undefined ? { statutLivraison: statut } : {}),
        ...(dto.dateExpedition !== undefined
          ? { dateExpedition: new Date(dto.dateExpedition) }
          : statut === 'EXPEDIEE' && !commande.dateExpedition
            ? { dateExpedition: new Date() }
            : {}),
        ...(dto.dateLivraison !== undefined
          ? { dateLivraison: new Date(dto.dateLivraison) }
          : (statut === 'LIVREE' || statut === 'LIVREE_PARTIELLE') && !commande.dateLivraison
            ? { dateLivraison: new Date() }
            : {}),
        ...(dto.transporteur !== undefined ? { transporteur: dto.transporteur?.trim() || null } : {}),
        ...(dto.noSuivi !== undefined ? { noSuivi: dto.noSuivi?.trim() || null } : {}),
        ...(dto.commentaireLivraison !== undefined
          ? { commentaireLivraison: dto.commentaireLivraison?.trim() || null }
          : {}),
      },
      select: {
        id: true,
        numero: true,
        statutLivraison: true,
        dateExpedition: true,
        dateLivraison: true,
        transporteur: true,
        noSuivi: true,
        commentaireLivraison: true,
      },
    });
  }
}
