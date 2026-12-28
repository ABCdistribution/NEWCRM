import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma, StatutCommandeApk } from '@crm/database';
import { PrismaService } from '../prisma/prisma.service';
import { idReprVariants } from '../common/id-repr.util';
import { codesRepresentantsDuPerimetre } from '../common/perimetre-codes.util';
import { LogistiqueService } from '../logistique/logistique.service';
import { SANS_WEB_NI_SAV } from '../common/commandes-appli.util';
import { CommandesService } from './commandes.service';
import { construireWhereApk } from './commandes-apk.service';
import { FiltreLivraison, QueryCommandesToutesDto } from './dto/query-commandes-toutes.dto';
import type { GroupeStatut } from '../logistique/logistique.types';

/** Groupes de suivi logistique couverts par chaque choix du filtre « Livraison ». */
const GROUPES_PAR_FILTRE: Record<FiltreLivraison, readonly GroupeStatut[]> = {
  EN_COURS: ['IN_TRANSIT', 'UNKNOWN'],
  LIVREE: ['DELIVERED'],
  EN_RETARD: ['LATE'],
  ANOMALIE: ['ANOMALY', 'DISPUTE'],
};

/** Profondeur maximale de la fusion : page * limit au plus (voir `findAll`). */
const PROFONDEUR_MAX = 5000;
/** Nombre maximal de clés CRM visibles utilisées pour la déduplication (au-delà : 400, affiner la recherche). */
const CLES_VISIBLES_MAX = 30_000;
/** Taille des lots de clés dans les `IN` (limite de paramètres de Prisma/Postgres). */
const LOT_CLES = 10_000;
/** Lignes ERP lues par lot lors du balayage de déduplication. */
const LOT_BALAYAGE = 500;
/** Nombre maximal de lots de balayage (garde-fou : 100 000 lignes ERP). */
const LOTS_BALAYAGE_MAX = 200;
/** Commandes ERP prises en compte pour la recherche CRM par n° ERP. */
const RECHERCHE_ERP_MAX = 500;
/** Durée de vie (ms) du cache des clés « orphelines » (commandes ERP portant un idCommandeApk sans commande CRM). */
const TTL_ORPHELINES_MS = 60_000;

export type LigneCommandeUnifiee = {
  cle: string;
  origine: 'CRM' | 'EDI';
  id: string;
  numero: string;
  date: Date | null;
  client: { id: string; enseigne: string | null; codeAs400: string | null; niveauClass: string | null } | null;
  promoteur: { displayName: string } | null;
  nbLignes: number;
  total: number;
  statut: string;
  livraison: unknown;
  detailId: string;
  detailType: 'apk' | 'erp';
  /** CRM seulement : n° de la commande ERP quand elle est intégrée. */
  numeroErp: string | null;
  /** CRM seulement : la commande a été envoyée par mail au client (elle ne part pas à Minos). */
  envoyeeParMail: boolean;
};

/**
 * Liste unifiée des commandes : commandes CRM (mobile, table `commandes_apk`) et commandes ERP (`commandes`).
 * Aucun périmètre n'est réécrit : on réutilise `construireWhereApk` (CRM) et `CommandesService.construireWhere` (ERP).
 */
/**
 * Numéro montré à l'utilisateur : celui de Minos quand la commande est partie ; le numéro de l'ancien CRM (chiffres
 * seuls) pour les commandes recopiées ; jamais l'identifiant technique du mobile (lettres), qui n'a aucun sens pour lui.
 */
export function numeroAffiche(r: { numeroMinos: number | null; idCommandeApk: string; statut: string }): string {
  if (r.numeroMinos !== null) return String(r.numeroMinos);
  if (/^\d+$/.test(r.idCommandeApk)) return r.idCommandeApk;
  return r.statut === 'EN_ATTENTE' ? 'En attente' : 'N° Minos à venir';
}

@Injectable()
export class CommandesToutesService {
  private orphelines: { cles: string[]; expire: number } | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly commandes: CommandesService,
    private readonly logistique: LogistiqueService,
  ) {}

  /**
   * Lien commande CRM <-> ERP : `commandes.idCommandeApk` = `commandes_apk.idCommandeApk` (pas de relation Prisma).
   * Une commande ERP portant un idCommandeApk qui existe dans `commandes_apk` est la version intégrée d'une commande
   * CRM : elle est écartée de la source EDI (la ligne CRM la représente, `numeroErp` en garde le n°). On ne garde donc
   * côté ERP que les commandes sans idCommandeApk et celles dont l'idCommandeApk n'a aucune commande CRM (« orphelines »,
   * héritage de l'ancien CRM). Seul l'ensemble des orphelines (petit) est lu, jamais celui des commandes liées.
   */
  private async clesOrphelines(): Promise<string[]> {
    if (this.orphelines && this.orphelines.expire > Date.now()) return this.orphelines.cles;
    const rows = await this.prisma.$queryRaw<{ cle: string }[]>(Prisma.sql`
      SELECT DISTINCT c."idCommandeApk" AS cle
      FROM commandes c
      WHERE c."idCommandeApk" IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM commandes_apk a WHERE a."idCommandeApk" = c."idCommandeApk")`);
    const cles = rows.map((r) => r.cle);
    this.orphelines = { cles, expire: Date.now() + TTL_ORPHELINES_MS };
    return cles;
  }

  /**
   * Fusion triée par date décroissante. Pagination : on lit les `page * limit` lignes les plus récentes de CHAQUE
   * source, on fusionne, on trie, puis on tranche la page. C'est exact, au prix d'une profondeur bornée : page * limit
   * ne peut pas dépasser 5000 (400 au-delà ; il faut alors affiner par recherche ou filtres). `total` = somme des deux
   * comptages (la source écartée par un filtre compte 0). Les commandes sans date passent en dernier.
   */
  async findAll(
    user: { id: string; role: string; idRepr: string | null; regionId?: string | null },
    query: QueryCommandesToutesDto,
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const profondeur = page * limit;
    if (profondeur > PROFONDEUR_MAX) {
      throw new BadRequestException(
        `Page trop profonde (${profondeur} lignes sur ${PROFONDEUR_MAX} au plus) : affinez la recherche ou les filtres.`,
      );
    }
    // Filtre « Livraison » : n° des commandes ERP dont le suivi correspond ; il vaut pour les deux sources.
    const numeros = query.livraison ? await this.logistique.numerosParGroupes(GROUPES_PAR_FILTRE[query.livraison]) : null;
    const veutCrm = query.origine !== 'EDI';
    const veutEdi = query.origine !== 'CRM';

    const whereCrm = await this.whereCrm(user, query, numeros);
    const [crm, edi] = await Promise.all([
      veutCrm ? this.sourceCrm(whereCrm, profondeur) : { rows: [], total: 0 },
      veutEdi ? this.sourceEdi(user, query, profondeur, whereCrm, numeros) : { rows: [], total: 0 },
    ]);

    // Même ordre que les requêtes SQL de chaque source : date décroissante, puis l'ordre propre à la source
    // (CRM : id décroissant ; ERP : numéro décroissant), conservé par `ordre` (rang dans la requête). Entre sources,
    // à date égale, CRM avant EDI. Les deux listes sont des préfixes de leur ordre SQL : la pagination reste stable.
    const tri = (a: LigneCommandeUnifiee & { ordre: number }, b: LigneCommandeUnifiee & { ordre: number }) => {
      const da = a.date ? a.date.getTime() : -Infinity;
      const db = b.date ? b.date.getTime() : -Infinity;
      if (da !== db) return db - da;
      if (a.origine !== b.origine) return a.origine === 'CRM' ? -1 : 1;
      return a.ordre - b.ordre;
    };
    const tranche = [...crm.rows, ...edi.rows].sort(tri).slice((page - 1) * limit, page * limit);

    const data = await this.completer(tranche, numeros);
    return { data, total: crm.total + edi.total, page, limit, totalCrm: crm.total, totalEdi: edi.total };
  }

  /**
   * Condition de la source CRM : `construireWhereApk` (périmètre inchangé) + recherche étendue au n° Minos (saisie
   * numérique) et au n° de la commande ERP liée (borné à 500 commandes ERP, pour une saisie très courte).
   */
  private async whereCrm(
    user: { id: string; role: string; idRepr: string | null; regionId?: string | null },
    query: QueryCommandesToutesDto,
    numeros: string[] | null,
  ): Promise<Prisma.CommandeApkWhereInput> {
    const codes =
      user.role === 'CHEF_SECTEUR' || user.role === 'DIRECTEUR_REGIONAL'
        ? await codesRepresentantsDuPerimetre(this.prisma, {
            id: user.id,
            role: user.role,
            idRepr: user.idRepr,
            regionId: user.regionId ?? null,
          })
        : null;
    const recherche = query.search?.trim();
    const extras: Prisma.CommandeApkWhereInput[] = [];
    if (recherche) {
      if (/^\d{1,9}$/.test(recherche)) extras.push({ numeroMinos: Number(recherche) });
      const erp = await this.prisma.commande.findMany({
        where: { numero: { contains: recherche, mode: 'insensitive' }, idCommandeApk: { not: null } },
        select: { idCommandeApk: true },
        take: RECHERCHE_ERP_MAX,
      });
      const cles = erp.map((c) => c.idCommandeApk).filter((c): c is string => !!c);
      if (cles.length) extras.push({ idCommandeApk: { in: cles } });
    }
    const where = construireWhereApk(
      user,
      { search: query.search, mes: query.mes, tous: query.tous },
      undefined,
      codes,
      extras,
    );
    if (!numeros) return where;
    // Une commande CRM n'a de livraison qu'une fois confirmée et intégrée à l'ERP.
    const liees = await this.prisma.commande.findMany({
      where: { numero: { in: numeros }, idCommandeApk: { not: null } },
      select: { idCommandeApk: true },
    });
    return {
      AND: [where, { statut: StatutCommandeApk.VALIDEE, idCommandeApk: { in: liees.map((c) => c.idCommandeApk!) } }],
    };
  }

  /** Lignes CRM les plus récentes (sans lignes d'articles ni livraison : complétés après la tranche). */
  private async sourceCrm(where: Prisma.CommandeApkWhereInput, profondeur: number) {
    const [rows, total] = await Promise.all([
      this.prisma.commandeApk.findMany({
        where,
        take: profondeur,
        orderBy: [{ dateCommande: 'desc' }, { id: 'desc' }],
        select: {
          id: true,
          idCommandeApk: true,
          numeroMinos: true,
          dateCommande: true,
          statut: true,
          emailEnvoyeLe: true,
          client: { select: { id: true, codeAs400: true, enseigne: true, niveauClass: true } },
          promoteur: { select: { displayName: true } },
        },
      }),
      this.prisma.commandeApk.count({ where }),
    ]);
    return {
      total,
      rows: rows.map(
        (r, ordre): LigneCommandeUnifiee & { ordre: number } => ({
          ordre,
          cle: `crm:${r.id}`,
          origine: 'CRM',
          id: r.id,
          numero: numeroAffiche(r),
          date: r.dateCommande,
          client: r.client,
          promoteur: r.promoteur,
          nbLignes: 0,
          total: 0,
          statut: r.statut,
          livraison: null,
          detailId: r.id,
          detailType: 'apk',
          numeroErp: null,
          envoyeeParMail: r.emailEnvoyeLe !== null,
        }),
      ),
    };
  }

  /**
   * Lignes ERP les plus récentes, dédupliquées : une ligne ERP n'est retirée que si sa jumelle CRM (même
   * idCommandeApk) est visible dans le résultat courant (même périmètre, même recherche, même filtre).
   */
  private async sourceEdi(
    user: { id: string; role: string; idRepr: string | null; regionId?: string | null },
    query: QueryCommandesToutesDto,
    profondeur: number,
    whereCrm: Prisma.CommandeApkWhereInput,
    numeros: string[] | null,
  ) {
    const { where: perimetre } = await this.commandes.construireWhere(
      { search: query.search, mes: query.mes, tous: query.tous },
      user,
    );
    // La page Commandes ne montre ni les sites web ni le SAV.
    const wherePerimetre: Prisma.CommandeWhereInput = {
      AND: [perimetre, SANS_WEB_NI_SAV, ...(numeros ? [{ numero: { in: numeros }, dateAnnulation: null }] : [])],
    };
    const select = {
      id: true,
      numero: true,
      dateCommande: true,
      dateAnnulation: true,
      statutLivraison: true,
      idRepr: true,
      montantTotal: true,
      client: { select: { id: true, codeAs400: true, enseigne: true, niveauClass: true } },
    } satisfies Prisma.CommandeSelect;
    const orderBy: Prisma.CommandeOrderByWithRelationInput[] = [
      { dateCommande: { sort: 'desc', nulls: 'last' } },
      { numero: 'desc' },
    ];

    let rows: Prisma.CommandeGetPayload<{ select: typeof select }>[] = [];
    let total = 0;

    // Tout le CRM est visible (aucune restriction de périmètre, aucune recherche) : seules les ERP sans jumelle CRM
    // (idCommandeApk nul ou « orphelin ») restent, en une requête.
    const crmToutVisible =
      !numeros &&
      !query.search?.trim() &&
      (user.role === 'ADMIN' || user.role === 'DIRECTION' || user.role === 'ADV' || (user.role === 'COMMERCIAL' && query.tous === '1'));

    if (crmToutVisible) {
      const where: Prisma.CommandeWhereInput = {
        AND: [wherePerimetre, { OR: [{ idCommandeApk: null }, { idCommandeApk: { in: await this.clesOrphelines() } }] }],
      };
      [rows, total] = await Promise.all([
        this.prisma.commande.findMany({ where, take: profondeur, orderBy, select }),
        this.prisma.commande.count({ where }),
      ]);
    } else {
      // Jumelles CRM visibles = clés des commandes CRM du résultat courant (bornées à CLES_VISIBLES_MAX).
      const visibles = await this.prisma.commandeApk.findMany({
        where: whereCrm,
        select: { idCommandeApk: true },
        take: CLES_VISIBLES_MAX + 1,
      });
      if (visibles.length > CLES_VISIBLES_MAX) {
        throw new BadRequestException('Trop de commandes CRM dans ce résultat : affinez la recherche ou les filtres.');
      }
      const cles = visibles.map((v) => v.idCommandeApk);
      const ensemble = new Set(cles);
      // total = ERP du périmètre - ERP dont la jumelle CRM est visible (comptées par lots de clés).
      const [brut, retirees] = await Promise.all([
        this.prisma.commande.count({ where: wherePerimetre }),
        (async () => {
          let n = 0;
          for (let i = 0; i < cles.length; i += LOT_CLES) {
            n += await this.prisma.commande.count({
              where: { AND: [wherePerimetre, { idCommandeApk: { in: cles.slice(i, i + LOT_CLES) } }] },
            });
          }
          return n;
        })(),
      ]);
      total = brut - retirees;
      // Lignes : balayage par lots dans l'ordre SQL jusqu'à `profondeur` lignes conservées.
      for (let lot = 0; lot < LOTS_BALAYAGE_MAX && rows.length < profondeur; lot++) {
        const paquet = await this.prisma.commande.findMany({
          where: wherePerimetre,
          skip: lot * LOT_BALAYAGE,
          take: LOT_BALAYAGE,
          orderBy,
          select: { ...select, idCommandeApk: true },
        });
        for (const r of paquet) {
          if (rows.length >= profondeur) break;
          if (!r.idCommandeApk || !ensemble.has(r.idCommandeApk)) rows.push(r);
        }
        if (paquet.length < LOT_BALAYAGE) break;
      }
    }

    return {
      total,
      rows: rows.map(
        (r, ordre): LigneCommandeUnifiee & { idRepr: string | null; ordre: number } => ({
          ordre,
          cle: `edi:${r.id}`,
          origine: 'EDI',
          id: r.id,
          numero: r.numero,
          date: r.dateCommande,
          client: r.client,
          promoteur: null,
          nbLignes: 0,
          total: Number(r.montantTotal),
          statut: r.dateAnnulation ? 'ANNULEE' : r.statutLivraison,
          livraison: null,
          detailId: r.id,
          detailType: 'erp',
          numeroErp: r.numero,
          envoyeeParMail: false,
          idRepr: r.idRepr,
        }),
      ),
    };
  }

  /** Complète la page tranchée : nombre de lignes, total, promoteur (EDI) et livraison, en requêtes groupées. */
  private async completer(
    tranche: (LigneCommandeUnifiee & { idRepr?: string | null; ordre?: number })[],
    filtrees: string[] | null,
  ) {
    const crm = tranche.filter((l) => l.origine === 'CRM');
    const edi = tranche.filter((l) => l.origine === 'EDI');

    // CRM : lignes (quantité x prix indicatif) et commande ERP intégrée (via idCommandeApk) pour n° ERP et livraison.
    const lignesCrm = crm.length
      ? await this.prisma.commandeApkLigne.findMany({
          where: { commandeApkId: { in: crm.map((l) => l.id) } },
          select: { commandeApkId: true, quantite: true, prixIndicatif: true },
        })
      : [];
    const parCrm = new Map<string, { n: number; total: number }>();
    for (const l of lignesCrm) {
      const c = parCrm.get(l.commandeApkId) ?? { n: 0, total: 0 };
      c.n += 1;
      c.total += l.quantite * Number(l.prixIndicatif ?? 0);
      parCrm.set(l.commandeApkId, c);
    }
    const idsApk = crm.length
      ? await this.prisma.commandeApk.findMany({
          where: { id: { in: crm.map((l) => l.id) }, statut: StatutCommandeApk.VALIDEE },
          select: { id: true, idCommandeApk: true },
        })
      : [];
    const erpLiees = idsApk.length
      ? await this.prisma.commande.findMany({
          where: { idCommandeApk: { in: idsApk.map((a) => a.idCommandeApk) } },
          select: { numero: true, idCommandeApk: true },
        })
      : [];
    const numeroErpParApk = new Map<string, string>();
    // Plusieurs commandes ERP pour une commande CRM : avec le filtre « Livraison », celle qui a fait retenir la ligne
    // passe devant, pour que la pastille affichée soit la bonne.
    const retenues = new Set(filtrees);
    const triees = [...erpLiees].sort((a, b) => Number(retenues.has(b.numero)) - Number(retenues.has(a.numero)));
    for (const c of triees) if (c.idCommandeApk && !numeroErpParApk.has(c.idCommandeApk)) numeroErpParApk.set(c.idCommandeApk, c.numero);
    const cleApkParId = new Map(idsApk.map((a) => [a.id, a.idCommandeApk]));

    // EDI : nombre de lignes et auteur (utilisateur dont le code représentant correspond, variantes « 68 » / « 068 »).
    const sums = edi.length
      ? await this.prisma.commandeLigne.groupBy({
          by: ['commandeId'],
          where: { commandeId: { in: edi.map((l) => l.id) } },
          _count: { _all: true },
        })
      : [];
    const nbParErp = new Map(sums.map((s) => [s.commandeId, s._count._all]));
    const variantes = [
      ...new Set(edi.map((l) => l.idRepr?.trim()).filter((c): c is string => !!c).flatMap((c) => idReprVariants(c))),
    ];
    const auteurs = variantes.length
      ? await this.prisma.user.findMany({
          where: { idRepr: { in: variantes } },
          select: { displayName: true, idRepr: true },
        })
      : [];
    const auteurParCode = new Map<string, { displayName: string }>();
    for (const u of auteurs) for (const v of idReprVariants(u.idRepr!.trim())) auteurParCode.set(v, { displayName: u.displayName });

    const numeros = [
      ...edi.map((l) => l.numero),
      ...[...numeroErpParApk.values()],
    ];
    const livraisons = numeros.length ? await this.logistique.livraisonsParNumeros(numeros) : new Map();

    return tranche.map(({ idRepr, ordre: _ordre, ...l }) => {
      if (l.origine === 'CRM') {
        const agg = parCrm.get(l.id);
        const cleApk = cleApkParId.get(l.id);
        const numeroErp = cleApk ? (numeroErpParApk.get(cleApk) ?? null) : null;
        return {
          ...l,
          nbLignes: agg?.n ?? 0,
          total: agg?.total ?? 0,
          numeroErp,
          livraison: (numeroErp && livraisons.get(numeroErp)) || null,
        };
      }
      return {
        ...l,
        nbLignes: nbParErp.get(l.id) ?? 0,
        promoteur: (idRepr && auteurParCode.get(idRepr.trim())) || null,
        livraison: livraisons.get(l.numero) ?? null,
      };
    });
  }
}
