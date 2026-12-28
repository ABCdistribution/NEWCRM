import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { SANS_WEB_NI_SAV } from '../common/commandes-appli.util';
import { ciblesMoisNombres } from '../common/objectif-mois.util';
import { NiveauClass, Prisma } from '@crm/database';
import { donneeNiveau, niveauDepuisAffichage, niveauVersAffichage } from '../common/niveau-class.util';
import { PrismaService } from '../prisma/prisma.service';
import { LogistiqueService } from '../logistique/logistique.service';
import { CreateClientDto } from './dto/create-client.dto';
import { UpdateClientDto } from './dto/update-client.dto';
import { QueryClientsDto } from './dto/query-clients.dto';
import { CreateContactDto, UpdateContactDto } from './dto/contact.dto';
import { idReprVariants } from '../common/id-repr.util';
import { codesRepresentantsDuPerimetre } from '../common/perimetre-codes.util';
import { clauseClientsDuPerimetre, filtreClientsDuPerimetre } from '../common/perimetre-clients.util';
import { filtreModifieDepuis, filtreSupprimes, lireModifieDepuis, TRI_MODIFIE_DEPUIS } from '../common/modifie-depuis';
import { joursPeriodicite } from '../common/periodicite.util';

/** Appelant dont on calcule le périmètre de magasins (utilisateur / secteur / région). */
type UtilisateurPerimetre = { id: string; role: string; idRepr: string | null; regionId?: string | null };

/** Forme d'un magasin chargé avec ses relations pour l'enrichissement. */
type EnrichInput = {
  id: string;
  codeAs400: string;
  enseigne: string;
  raisonSociale: string;
  ville: string | null;
  codePostal: string | null;
  actif: boolean;
  niveauClass: NiveauClass | null;
  suiviPem: boolean;
  idCommercial1: string | null;
  idCommercial2: string | null;
  commerciaux: { id: string; displayName: string; idRepr: string | null }[];
  periodicites: { periodicite: { code: number | null; libelle: string } }[];
  updatedAt?: Date;
  deletedAt?: Date | null;
};

import type { ImperatifsDto } from './clients.controller';

@Injectable()
export class ClientsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly logistique: LogistiqueService,
  ) {}

  async findAll(
    query: QueryClientsDto,
    user?: { id?: string; role: string; idRepr: string | null; regionId?: string | null },
  ) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    // Un commercial relié à un code représentant ne voit que SES magasins
    // (il est idCommercial1 ou idCommercial2, équivalence « 68 » ↔ « 068 » incluse).
    // Un non-commercial (direction) peut demander le portefeuille d'un code via ?repr=.
    // Un commercial est scopé à ses magasins par défaut, mais peut demander la
    // vue globale (tous=1 — décochage du filtre « Mes magasins » dans ABC Sales).
    // ?repr= : pour COMMERCIAL / CS / DR le code demandé doit appartenir à leur périmètre (sinon liste vide).
    let reprDemande: string[] | null = query.repr ? idReprVariants(query.repr) : null;
    if (reprDemande && user?.id && ['COMMERCIAL', 'CHEF_SECTEUR', 'DIRECTEUR_REGIONAL'].includes(user.role)) {
      const permis = await this.codesDuPerimetre({
        id: user.id,
        role: user.role,
        idRepr: user.idRepr,
        regionId: user.regionId ?? null,
      });
      if (permis !== null && !reprDemande.some((c) => permis.includes(c))) reprDemande = [];
    }
    const mine =
      user?.role === 'COMMERCIAL' && user.idRepr && query.tous !== '1'
        ? idReprVariants(user.idRepr)
        : reprDemande;

    // « Mes clients » : périmètre de l'appelant (mêmes codes représentants que la carte). Il ne fait que RESTREINDRE :
    // codes null (siège, direction, admin) = pas de restriction, [] = aucun client.
    const conditions: Prisma.ClientWhereInput[] = [];
    if (query.mes === '1' && user?.id) {
      const codes = await this.codesDuPerimetre({
        id: user.id,
        role: user.role,
        idRepr: user.idRepr,
        regionId: user.regionId ?? null,
      });
      if (codes !== null) {
        conditions.push(clauseClientsDuPerimetre(user, codes) ?? {});
      }
    }
    if (query.niveau) {
      if (query.niveau.toLowerCase() === 'aucun') conditions.push({ niveauClass: null });
      else {
        const niveau = niveauDepuisAffichage(query.niveau);
        if (!niveau) throw new BadRequestException('niveau doit valoir A++, A+, une classe de A à G ou « aucun »');
        conditions.push({ niveauClass: niveau });
      }
    }
    // Chaque mot doit se retrouver dans l'un des champs (« auchan rouen », « 67000 ») ou dans le nom du promoteur qui
    // porte le client (relation `commerciaux`, sinon codes représentants Minos idCommercial1/2).
    for (const mot of (query.search ?? '').replace(/[%_\\]/g, ' ').split(/\s+/).filter(Boolean).slice(0, 4)) {
      const porteurs = await this.prisma.user.findMany({
        where: { displayName: { contains: mot, mode: 'insensitive' } },
        select: { id: true, idRepr: true },
        take: 50,
      });
      const codesPorteurs = [
        ...new Set(porteurs.flatMap((u) => (u.idRepr?.trim() ? idReprVariants(u.idRepr.trim()) : []))),
      ];
      conditions.push({
        OR: [
          { enseigne: { contains: mot, mode: 'insensitive' } },
          { raisonSociale: { contains: mot, mode: 'insensitive' } },
          { codeAs400: { contains: mot, mode: 'insensitive' } },
          { ville: { contains: mot, mode: 'insensitive' } },
          { codePostal: { contains: mot, mode: 'insensitive' } },
          ...(porteurs.length ? [{ commerciaux: { some: { id: { in: porteurs.map((u) => u.id) } } } }] : []),
          ...(codesPorteurs.length
            ? [{ idCommercial1: { in: codesPorteurs } }, { idCommercial2: { in: codesPorteurs } }]
            : []),
        ],
      });
    }

    // Synchro incrémentale : lignes modifiées depuis l'instant donné, supprimées logiquement comprises (ET avec le
    // périmètre et les filtres ci-dessus et ci-dessous, jamais à leur place).
    const depuis = lireModifieDepuis(query.modifieDepuis);

    const where: Prisma.ClientWhereInput = {
      ...filtreSupprimes(depuis),
      ...filtreModifieDepuis(depuis),
      ...(query.actif !== undefined ? { actif: query.actif === 'true' } : {}),
      // Vrais points de vente uniquement (le référentiel Minos contient aussi des
      // pseudo-clients PLV / mobilier sans adresse).
      ...(query.avecAdresse === '1' ? { codePostal: { not: null } } : {}),
      ...(mine
        ? { OR: [{ idCommercial1: { in: mine } }, { idCommercial2: { in: mine } }] }
        : {}),
      // AND explicite pour ne pas écraser le OR du scoping ci-dessus.
      ...(conditions.length > 0 ? { AND: conditions } : {}),
    };

    // L'enrichissement (CA du mois, dernière visite, alertes) lit commandes et visites : jamais pour le marketing.
    const enrich = (query.enrich === 'true' || query.enrich === '1') && user?.role !== 'MARKETING';

    const [data, total] = await Promise.all([
      this.prisma.client.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: depuis ? TRI_MODIFIE_DEPUIS : query.avecAdresse === '1' ? { enseigne: 'asc' } : { createdAt: 'desc' },
        ...(enrich
          ? {
              include: {
                commerciaux: { select: { id: true, displayName: true, idRepr: true } },
                periodicites: {
                  where: { deletedAt: null },
                  take: 1,
                  orderBy: { createdAt: 'desc' as const },
                  select: { periodicite: { select: { code: true, libelle: true } } },
                },
              },
            }
          : {}),
      }),
      this.prisma.client.count({ where }),
    ]);

    return {
      data: enrich ? await this.enrichirClients(data as unknown as EnrichInput[], depuis !== undefined) : data,
      total,
      page,
      limit,
      scope:
        user?.role === 'COMMERCIAL' && user.idRepr && query.tous !== '1'
          ? { type: 'mine' as const, idRepr: user.idRepr }
          : query.repr
            ? { type: 'repr' as const, idRepr: query.repr }
            : { type: 'global' as const, idRepr: null },
    };
  }

  /**
   * Clients passés inactifs sur un mois (« AAAA-MM »). L'historique n'est PAS encore enregistré : le CRM ne garde que
   * l'état `actif` du client, sans auteur, date, directeur régional, envoi à l'ADV ni indicateur « retiré de l'AS400 ».
   * La route existe pour fixer le contrat de l'écran et répond « indisponible » plutôt qu'une liste vide trompeuse.
   * À construire (migration + audit) : journal des changements d'état d'un client (client, auteur, date), envoi à
   * l'ADV, présence du client dans le dernier fichier AS400 ; la liste sera alors bornée au périmètre de l'appelant
   * (DR : sa région, CS : ses promoteurs) via `codesRepresentantsDuPerimetre`.
   */
  passesInactifs(mois?: string) {
    return {
      disponible: false as const,
      mois: mois && /^\d{4}-(0[1-9]|1[0-2])$/.test(mois) ? mois : null,
      depuis: null as string | null,
      // Contrat d'une ligne (historique à construire) : `niveauClass` = classe du magasin (A++, A+, A à G), null si non classé.
      lignes: [] as { clientId: string; enseigne: string; ville: string | null; niveauClass: string | null }[],
    };
  }

  /**
   * Codes représentants du périmètre de l'utilisateur : voir `codesRepresentantsDuPerimetre` (règle partagée avec la
   * recherche générale). null = pas de restriction ; [] = périmètre vide.
   */
  private codesDuPerimetre(user: {
    id: string;
    role: string;
    idRepr: string | null;
    regionId: string | null;
  }): Promise<string[] | null> {
    return codesRepresentantsDuPerimetre(this.prisma, user);
  }

  /**
   * Points de vente géolocalisables (id, enseigne, ville, CP, classe) — pour la carte.
   * Scopé au périmètre du connecté : CS = ses promoteurs, DR = sa région, direction = tout.
   */
  async findGeo(user: { id: string; role: string; idRepr: string | null; regionId: string | null }) {
    const codes = await this.codesDuPerimetre(user);
    const perimetre = clauseClientsDuPerimetre(user, codes);
    return this.prisma.client.findMany({
      where: {
        deletedAt: null,
        actif: true,
        codePostal: { not: null },
        ...(perimetre ?? {}),
      },
      select: { id: true, enseigne: true, raisonSociale: true, ville: true, codePostal: true, niveauClass: true, latitude: true, longitude: true },
      orderBy: { enseigne: 'asc' },
    });
  }

  /**
   * Ajoute à chaque magasin de la page : CA du mois, Δ vs N-1, dernière visite
   * (en jours) + périodicité, CS (commercial), et un état/alerte DÉRIVÉS.
   * Règles dérivées (ajustables) : « en retard » si jours depuis la dernière
   * visite > intervalle de la périodicité ; alerte = en retard ; état = 🟢 si à
   * jour et CA ≥ N-1, 🟠 si en retard OU CA en baisse, 🔴 si les deux.
   */
  private async enrichirClients(rows: EnrichInput[], avecHorodatage = false) {
    const ids = rows.map((r) => r.id);
    if (ids.length === 0) return [];

    const now = new Date();
    const debut = new Date(now.getFullYear(), now.getMonth(), 1);
    const fin = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    const debutN1 = new Date(now.getFullYear() - 1, now.getMonth(), 1);
    const finN1 = new Date(now.getFullYear() - 1, now.getMonth() + 1, 1);

    const [caMois, caN1, derniereVisite] = await Promise.all([
      this.prisma.$queryRaw<{ clientId: string; ca: number }[]>`
        SELECT co."clientId", COALESCE(SUM(co."montantTotal"), 0)::float8 AS ca
        FROM commandes co
        WHERE co."clientId" = ANY(${ids}::uuid[])
          AND co."dateAnnulation" IS NULL
          AND co."dateCommande" >= ${debut} AND co."dateCommande" < ${fin}
        GROUP BY 1`,
      this.prisma.$queryRaw<{ clientId: string; ca: number }[]>`
        SELECT co."clientId", COALESCE(SUM(co."montantTotal"), 0)::float8 AS ca
        FROM commandes co
        WHERE co."clientId" = ANY(${ids}::uuid[])
          AND co."dateAnnulation" IS NULL
          AND co."dateCommande" >= ${debutN1} AND co."dateCommande" < ${finN1}
        GROUP BY 1`,
      this.prisma.visite.groupBy({
        by: ['clientId'],
        where: { clientId: { in: ids }, deletedAt: null },
        _max: { createdAt: true },
      }),
    ]);

    const caMoisById = new Map(caMois.map((r) => [r.clientId, r.ca]));
    const caN1ById = new Map(caN1.map((r) => [r.clientId, r.ca]));
    const derVisById = new Map(derniereVisite.map((r) => [r.clientId, r._max.createdAt]));

    // Le CS en charge : la relation `commerciaux` quand elle existe (saisie CRM),
    // sinon résolution des codes Minos idCommercial1/2 vers les utilisateurs.
    const canon = (v: string) => (/^\d+$/.test(v) ? String(Number(v)) : v);
    const codes = new Set<string>();
    for (const c of rows) {
      for (const code of [c.idCommercial1, c.idCommercial2]) {
        const t = code?.trim();
        if (t) for (const v of idReprVariants(t)) codes.add(v);
      }
    }
    const porteurs = codes.size
      ? await this.prisma.user.findMany({
          where: { idRepr: { in: [...codes] } },
          select: { id: true, displayName: true, idRepr: true },
        })
      : [];
    const porteurParCode = new Map(porteurs.map((u) => [canon(u.idRepr!), u]));

    return rows.map((c) => {
      const ca = caMoisById.get(c.id) ?? 0;
      const n1 = caN1ById.get(c.id) ?? 0;
      const deltaPct = n1 > 0 ? Math.round(((ca - n1) / n1) * 100) : null;

      const derniere = derVisById.get(c.id) ?? null;
      const jours = derniere
        ? Math.floor((now.getTime() - new Date(derniere).getTime()) / 86_400_000)
        : null;

      const periodicite = c.periodicites[0]?.periodicite ?? null;
      const intervalle = joursPeriodicite(periodicite);
      const enRetard = intervalle !== null && jours !== null && jours > intervalle;

      const enBaisse = deltaPct !== null && deltaPct < 0;
      const alertes = enRetard ? 1 : 0;
      const etat = enRetard && enBaisse ? 'alerte' : enRetard || enBaisse ? 'attention' : 'ok';

      const code1 = c.idCommercial1?.trim();
      const code2 = c.idCommercial2?.trim();
      const cs =
        c.commerciaux[0] ??
        (code1 ? porteurParCode.get(canon(code1)) : undefined) ??
        (code2 ? porteurParCode.get(canon(code2)) : undefined) ??
        null;

      return {
        id: c.id,
        codeAs400: c.codeAs400,
        enseigne: c.enseigne,
        raisonSociale: c.raisonSociale,
        ville: c.ville,
        codePostal: c.codePostal,
        actif: c.actif,
        niveauClass: niveauVersAffichage(c.niveauClass),
        suiviPem: c.suiviPem,
        cs: cs ? { id: cs.id, displayName: cs.displayName, idRepr: cs.idRepr } : null,
        caMois: ca,
        deltaPct,
        derniereVisiteJours: jours,
        periodicite: periodicite?.libelle ?? null,
        enRetard,
        enBaisse,
        alertes,
        etat,
        // Synchro incrémentale uniquement : de quoi dédoublonner et effacer les magasins supprimés.
        ...(avecHorodatage ? { updatedAt: c.updatedAt, deletedAt: c.deletedAt ?? null } : {}),
      };
    });
  }

  async findOne(id: string) {
    const client = await this.prisma.client.findFirst({ where: { id, deletedAt: null } });
    if (!client) {
      throw new NotFoundException(`Client ${id} introuvable`);
    }
    return client;
  }

  /**
   * Vérifie que le magasin existe ET appartient au périmètre de l'appelant (même règle que `findOneDetail`) : hors
   * périmètre = 404, indiscernable d'un magasin inexistant.
   */
  private async assurerAcces(id: string, user: UtilisateurPerimetre): Promise<void> {
    const client = await this.prisma.client.findFirst({
      where: { id, deletedAt: null, ...(await filtreClientsDuPerimetre(this.prisma, user)) },
      select: { id: true },
    });
    if (!client) {
      throw new NotFoundException(`Client ${id} introuvable`);
    }
  }

  /**
   * Fiche magasin complète : relations CRM + compteurs (visites, commandes). Limitée au périmètre de l'appelant (même
   * règle que « Mes clients ») : un magasin hors périmètre répond 404, comme un magasin inexistant.
   *
   * Exception : un promoteur (COMMERCIAL) peut CONSULTER la fiche de tout client ACTIF de la société (liste « Tous les
   * clients » de l'app). Hors de son portefeuille, la fiche est amputée : ni notes, ni objectif de CA (les impératifs du magasin restent lisibles), ni compteurs de
   * visites et de commandes, ni coordonnées directes des contacts (`horsPerimetre: true`). L'historique, le journal et les écritures restent bornés au périmètre.
   */
  async findOneDetail(id: string, user: { id: string; role: string; idRepr: string | null; regionId?: string | null }) {
    const filtrePerimetre = await filtreClientsDuPerimetre(this.prisma, user);
    const dansPerimetre =
      (await this.prisma.client.count({ where: { id, deletedAt: null, ...filtrePerimetre } })) > 0;
    const lectureElargie = !dansPerimetre && user.role === 'COMMERCIAL';
    if (!dansPerimetre && !lectureElargie) throw new NotFoundException(`Client ${id} introuvable`);
    const client = await this.prisma.client.findFirst({
      where: { id, deletedAt: null, ...(lectureElargie ? { actif: true } : {}) },
      include: {
        secteur: { select: { id: true, code: true, nom: true } },
        centrale: { select: { id: true, code: true, nom: true } },
        commerciaux: { select: { id: true, displayName: true, idRepr: true, role: true } },
        contacts: {
          where: { deletedAt: null },
          orderBy: [{ nom: 'asc' }],
          select: {
            id: true,
            prenom: true,
            nom: true,
            poste: true,
            typePoste: true,
            fixe: true,
            portable: true,
            mail: true,
          },
        },
        notes: {
          where: { deletedAt: null },
          orderBy: { createdAt: 'desc' },
          take: 20,
          select: {
            id: true,
            remarque: true,
            createdAt: true,
            auteur: { select: { displayName: true } },
          },
        },
        imperatif: true,
        periodicites: {
          where: { deletedAt: null },
          orderBy: { createdAt: 'desc' },
          select: { id: true, periodicite: { select: { id: true, code: true, libelle: true } } },
        },
        _count: { select: { visites: true, commandes: true } },
        // Objectifs de CA annuels de l'année en cours et des suivantes (briefing de visite de l'app mobile) : tant que
        // l'objectif de l'année en cours n'est pas saisi, l'app retient celui de la première année à venir.
        objectifs: {
          where: { annee: { gte: new Date().getFullYear() } },
          orderBy: { annee: 'asc' },
          select: { annee: true, cibleCa: true, ciblesMois: true },
        },
      },
    });
    if (!client) {
      throw new NotFoundException(`Client ${id} introuvable`);
    }
    if (lectureElargie) {
      const { notes, objectifs, _count, contacts, ...reste } = client;
      void notes;
      void objectifs;
      void _count;
      // Contacts nommés sans leurs coordonnées directes (téléphones, e-mail) : réservées au périmètre.
      const contactsSansCoordonnees = contacts.map((c) => ({ ...c, fixe: null, portable: null, mail: null }));
      return { ...reste, contacts: contactsSansCoordonnees, notes: [], objectifs: [], horsPerimetre: true as const };
    }
    return { ...client, objectifs: client.objectifs.map((o) => ({ annee: o.annee, cibleCa: Number(o.cibleCa), ciblesMois: ciblesMoisNombres(o) })) };
  }

  /**
   * Historique du magasin : dernières commandes, dernières visites,
   * et CA mensuel N / N-1 (commandes non annulées).
   */
  async findHistorique(id: string, user: UtilisateurPerimetre, appli = false) {
    await this.assurerAcces(id, user); // 404 si le client n'existe pas ou est hors périmètre

    const anneeN = new Date().getFullYear();

    const [commandes, visites, caRows] = await Promise.all([
      this.prisma.commande.findMany({
        where: { clientId: id, ...(appli ? SANS_WEB_NI_SAV : {}) },
        orderBy: [{ dateCommande: 'desc' }, { createdAt: 'desc' }],
        take: 10,
        select: {
          id: true,
          numero: true,
          typeCmd: true,
          dateCommande: true,
          dateAnnulation: true,
          idRepr: true, // toutes les commandes du magasin, y compris celles d'autres représentants
          idCommandeApk: true,
          montantTotal: true,
          statutLivraison: true,
          dateExpedition: true,
          dateLivraison: true,
          transporteur: true,
          noSuivi: true,
          _count: { select: { lignes: true } },
        },
      }),
      this.prisma.visite.findMany({
        where: { clientId: id, deletedAt: null },
        orderBy: { createdAt: 'desc' },
        take: 10,
        select: {
          id: true,
          createdAt: true,
          dnAbc: true,
          dnConcurrence: true,
          pem: true,
          promoteur: { select: { displayName: true } },
          _count: { select: { photos: true } },
        },
      }),
      this.prisma.$queryRaw<{ annee: number; mois: number; ca: number }[]>`
        SELECT EXTRACT(YEAR FROM c."dateCommande")::int AS annee,
               EXTRACT(MONTH FROM c."dateCommande")::int AS mois,
               COALESCE(SUM(c."montantTotal"), 0)::float8 AS ca
        FROM commandes c
        WHERE c."clientId" = ${id}::uuid
          AND c."dateAnnulation" IS NULL
          AND c."dateCommande" IS NOT NULL
          AND EXTRACT(YEAR FROM c."dateCommande") IN (${anneeN}, ${anneeN - 1})
        GROUP BY 1, 2
        ORDER BY 1, 2
      `,
    ]);

    // Livraisons DeliveryFlow des commandes affichées : une seule requête.
    const livraisons = await this.logistique.livraisonsParNumeros(commandes.map((c) => c.numero));

    // CA par mois sur 12 colonnes, pour N et N-1.
    const caN = Array<number>(12).fill(0);
    const caN1 = Array<number>(12).fill(0);
    for (const r of caRows) {
      if (r.annee === anneeN) caN[r.mois - 1] = r.ca;
      else if (r.annee === anneeN - 1) caN1[r.mois - 1] = r.ca;
    }

    return {
      commandes: commandes.map((c) => ({
        id: c.id,
        numero: c.numero,
        typeCmd: c.typeCmd,
        dateCommande: c.dateCommande,
        annulee: c.dateAnnulation !== null,
        idRepr: c.idRepr,
        viaMobile: c.idCommandeApk !== null,
        nbLignes: c._count.lignes,
        total: Number(c.montantTotal),
        statutLivraison: c.statutLivraison,
        dateExpedition: c.dateExpedition,
        dateLivraison: c.dateLivraison,
        transporteur: c.transporteur,
        noSuivi: c.noSuivi,
        livraison: livraisons.get(c.numero) ?? null,
      })),
      visites,
      ca: { anneeN, courbeN: caN, courbeN1: caN1 },
    };
  }

  // --- Contacts (CRM, jamais touchés par l'import Minos) -----------------

  async addContact(clientId: string, dto: CreateContactDto, user: UtilisateurPerimetre) {
    await this.assurerAcces(clientId, user); // 404 si le client n'existe pas ou est hors périmètre
    return this.prisma.clientContact.create({
      data: { ...dto, clientId, creeParId: user.id },
    });
  }

  async updateContact(clientId: string, contactId: string, dto: UpdateContactDto, user: UtilisateurPerimetre) {
    await this.assurerAcces(clientId, user);
    const contact = await this.prisma.clientContact.findFirst({
      where: { id: contactId, clientId, deletedAt: null },
    });
    if (!contact) {
      throw new NotFoundException(`Contact ${contactId} introuvable pour ce client`);
    }
    return this.prisma.clientContact.update({ where: { id: contactId }, data: dto });
  }

  async removeContact(clientId: string, contactId: string, user: UtilisateurPerimetre) {
    await this.assurerAcces(clientId, user);
    const contact = await this.prisma.clientContact.findFirst({
      where: { id: contactId, clientId, deletedAt: null },
    });
    if (!contact) {
      throw new NotFoundException(`Contact ${contactId} introuvable pour ce client`);
    }
    await this.prisma.clientContact.update({
      where: { id: contactId },
      data: { deletedAt: new Date() },
    });
    return { id: contactId, deleted: true };
  }

  // --- Notes terrain (CRM, jamais touchées par l'import Minos) -----------

  /**
   * Enregistre une visite commerciale (questionnaire ABC Pilot) : une Visite portée
   * par le connecté + une réponse par question de la checklist (créées à la
   * volée par libellé), le remplissage linéaire (pmcEtat), le compte rendu
   * (pmcCommentaire) et la date de prochaine visite (queueDate).
   */
  async createVisiteCommerciale(
    clientId: string,
    user: UtilisateurPerimetre,
    dto: {
      avecRdv?: boolean;
      objets?: string[];
      remplissage?: string;
      compteRendu?: string;
      prochaineVisite?: string;
      reponses?: { libelle: string; ok: boolean; remarque?: string }[];
      idApk?: string;
      debut?: string;
      fin?: string;
    },
  ) {
    await this.assurerAcces(clientId, user); // 404 si le client n'existe pas ou est hors périmètre
    const userId = user.id;
    // Rejeu de l'outbox mobile : la visite existe déjà (Visite.idApk est unique).
    if (dto.idApk) {
      const existante = await this.prisma.visite.findUnique({
        where: { idApk: dto.idApk },
        select: { id: true, createdAt: true, promoteurId: true },
      });
      if (existante) {
        if (existante.promoteurId !== userId) throw new ForbiddenException('idApk déjà utilisé par un autre utilisateur');
        return { id: existante.id, createdAt: existante.createdAt, dejaSynchronisee: true };
      }
    }
    // Transaction : un rejeu après échec partiel ne laisse jamais une visite à moitié écrite.
    return this.prisma.$transaction(async (tx) => {
      const visite = await tx.visite.create({
        data: {
          promoteurId: userId,
          clientId,
          idApk: dto.idApk ?? null,
          motif: `Visite commerciale${dto.avecRdv ? ' avec RDV' : ''}${dto.objets?.length ? ' — ' + dto.objets.join(', ') : ''}`,
          pmcEtat: dto.remplissage ?? null,
          pmcCommentaire: dto.compteRendu?.trim() || null,
          queueDate: dto.prochaineVisite ? new Date(dto.prochaineVisite) : null,
        },
        select: { id: true, createdAt: true },
      });
      for (const [i, r] of (dto.reponses ?? []).entries()) {
        // La question est identifiée par son libellé — créée au premier usage.
        let question = await tx.questionVisite.findFirst({
          where: { libelle: r.libelle, deletedAt: null },
        });
        question ??= await tx.questionVisite.create({
          data: { libelle: r.libelle, type: 'CASE_A_COCHER', ordre: 100 + i, creeParId: userId },
        });
        await tx.visiteReponse.create({
          data: {
            visiteId: visite.id,
            questionId: question.id,
            valeur: `${r.ok ? 'oui' : 'non'}${r.remarque?.trim() ? ' — ' + r.remarque.trim() : ''}`,
          },
        });
      }
      if (dto.debut) {
        await tx.visiteStep.create({
          data: { visiteId: visite.id, etape: 'DEBUT_VISITE_CS', horodatage: new Date(dto.debut) },
        });
      }
      await tx.visiteStep.create({
        data: { visiteId: visite.id, etape: 'FIN_VISITE_CS', horodatage: dto.fin ? new Date(dto.fin) : new Date() },
      });
      return { ...visite, dejaSynchronisee: false };
    });
  }

  /** Journalise un appel passé au magasin (bouton « Appeler » de la gestion des magasins secteur). */
  async createAppel(
    clientId: string,
    user: UtilisateurPerimetre,
    dto: { dateAppel?: string; dureeSec?: number; resultat?: 'REPONDU' | 'SANS_REPONSE' | 'MESSAGERIE' | 'RAPPEL_PREVU'; commentaire?: string; idApk?: string },
  ) {
    await this.assurerAcces(clientId, user); // 404 si le client n'existe pas ou est hors périmètre
    const auteurId = user.id;
    if (dto.idApk) {
      const existant = await this.prisma.clientAppel.findUnique({ where: { idApk: dto.idApk } });
      if (existant) return { id: existant.id, idApk: dto.idApk, dejaSynchronise: true };
    }
    const appel = await this.prisma.clientAppel.create({
      data: {
        clientId,
        auteurId,
        dateAppel: dto.dateAppel ? new Date(dto.dateAppel) : new Date(),
        dureeSec: dto.dureeSec ?? null,
        resultat: dto.resultat ?? 'REPONDU',
        commentaire: dto.commentaire?.trim() || null,
        idApk: dto.idApk ?? null,
      },
      select: { id: true, dateAppel: true, resultat: true },
    });
    return { ...appel, dejaSynchronise: false };
  }

  /** Journalise un email envoyé au magasin. */
  async createEmail(
    clientId: string,
    user: UtilisateurPerimetre,
    dto: { dateEmail?: string; destinataire?: string; sujet?: string; commentaire?: string; idApk?: string },
  ) {
    await this.assurerAcces(clientId, user); // 404 si le client n'existe pas ou est hors périmètre
    const auteurId = user.id;
    if (dto.idApk) {
      const existant = await this.prisma.clientEmail.findUnique({ where: { idApk: dto.idApk } });
      if (existant) return { id: existant.id, idApk: dto.idApk, dejaSynchronise: true };
    }
    const email = await this.prisma.clientEmail.create({
      data: {
        clientId,
        auteurId,
        dateEmail: dto.dateEmail ? new Date(dto.dateEmail) : new Date(),
        destinataire: dto.destinataire?.trim() || null,
        sujet: dto.sujet?.trim() || null,
        commentaire: dto.commentaire?.trim() || null,
        idApk: dto.idApk ?? null,
      },
      select: { id: true, dateEmail: true },
    });
    return { ...email, dejaSynchronise: false };
  }

  /** Derniers contacts (appels + emails mêlés, plus récent d'abord) — affiché dans la modale magasin. */
  async journalContacts(clientId: string, user: UtilisateurPerimetre, limit = 10) {
    await this.assurerAcces(clientId, user); // 404 si le client n'existe pas ou est hors périmètre
    const [appels, emails] = await Promise.all([
      this.prisma.clientAppel.findMany({
        where: { clientId, deletedAt: null },
        orderBy: { dateAppel: 'desc' },
        take: limit,
        select: { id: true, dateAppel: true, resultat: true, commentaire: true, auteur: { select: { displayName: true } } },
      }),
      this.prisma.clientEmail.findMany({
        where: { clientId, deletedAt: null },
        orderBy: { dateEmail: 'desc' },
        take: limit,
        select: { id: true, dateEmail: true, sujet: true, commentaire: true, auteur: { select: { displayName: true } } },
      }),
    ]);
    const items = [
      ...appels.map((a) => ({ type: 'APPEL' as const, id: a.id, date: a.dateAppel, resultat: a.resultat, commentaire: a.commentaire, auteur: a.auteur?.displayName ?? null })),
      ...emails.map((e) => ({ type: 'EMAIL' as const, id: e.id, date: e.dateEmail, sujet: e.sujet, commentaire: e.commentaire, auteur: e.auteur?.displayName ?? null })),
    ].sort((a, b) => b.date.getTime() - a.date.getTime());
    return { data: items.slice(0, limit) };
  }

  /** Impératifs du magasin : remplace l'ensemble (un champ absent redevient « non renseigné »). */
  async setImperatifs(clientId: string, dto: ImperatifsDto, user: UtilisateurPerimetre & { displayName: string }) {
    await this.assurerAcces(clientId, user);
    const data = {
      joursAutorises: [...dto.joursAutorises].sort((a, b) => a - b),
      avantOuverture: dto.avantOuverture ?? null,
      chaussuresSecurite: dto.chaussuresSecurite ?? null,
      carteIdentite: dto.carteIdentite ?? null,
      attestation: dto.attestation ?? null,
      livraison: dto.livraison ?? null,
      flasher: dto.flasher ?? null,
      edi: dto.edi ?? null,
      majPar: user.displayName,
    };
    return this.prisma.clientImperatif.upsert({ where: { clientId }, create: { clientId, ...data }, update: data });
  }

  async addNote(clientId: string, remarque: string, user: UtilisateurPerimetre, idApk?: string) {
    await this.assurerAcces(clientId, user); // 404 si le client n'existe pas ou est hors périmètre
    const auteurId = user.id;
    // Idempotence : l'outbox mobile peut rejouer la même note sans doublon.
    if (idApk) {
      const existante = await this.prisma.clientNote.findFirst({
        where: { idApk, deletedAt: null },
        select: {
          id: true,
          remarque: true,
          createdAt: true,
          auteur: { select: { displayName: true } },
        },
      });
      if (existante) return existante;
    }
    return this.prisma.clientNote.create({
      data: { clientId, remarque, auteurId, idApk: idApk ?? null },
      select: {
        id: true,
        remarque: true,
        createdAt: true,
        auteur: { select: { displayName: true } },
      },
    });
  }

  /**
   * Fiches du portefeuille pour la réplication mobile : contacts et notes de
   * chaque magasin en UN appel, limité au périmètre de l'appelant (même règle que `GET /clients?mes=1` : promoteur =
   * ses magasins, chef de secteur = ceux de ses promoteurs, directeur régional = ceux de sa région).
   */
  async findFiches(user: UtilisateurPerimetre) {
    return this.prisma.client.findMany({
      where: {
        deletedAt: null,
        // Magasins inactifs : ni téléchargés sur les téléphones (voir `GET /clients?actif=true`), ni leurs fiches.
        actif: true,
        ...(await filtreClientsDuPerimetre(this.prisma, user)),
      },
      select: {
        id: true,
        contacts: {
          where: { deletedAt: null },
          orderBy: [{ nom: 'asc' }],
          select: {
            id: true,
            prenom: true,
            nom: true,
            poste: true,
            fixe: true,
            portable: true,
            mail: true,
          },
        },
        notes: {
          where: { deletedAt: null },
          orderBy: { createdAt: 'desc' },
          take: 20,
          select: {
            id: true,
            remarque: true,
            createdAt: true,
            idApk: true,
            auteur: { select: { displayName: true } },
          },
        },
      },
    });
  }

  async removeNote(clientId: string, noteId: string, user: UtilisateurPerimetre) {
    await this.assurerAcces(clientId, user);
    const note = await this.prisma.clientNote.findFirst({
      where: { id: noteId, clientId, deletedAt: null },
    });
    if (!note) {
      throw new NotFoundException(`Note ${noteId} introuvable pour ce client`);
    }
    await this.prisma.clientNote.update({ where: { id: noteId }, data: { deletedAt: new Date() } });
    return { id: noteId, deleted: true };
  }

  // --- Périodicité de visite (CRM) ---------------------------------------

  /** Nomenclature des périodicités actives (référentiel legacy 1..6, plus 7 « Tous les 2 mois »). */
  listPeriodicites() {
    return this.prisma.periodicite.findMany({
      where: { actif: true },
      select: { id: true, code: true, libelle: true },
      orderBy: { code: 'asc' },
    });
  }

  /** Remplace la périodicité du client (null = aucune). Historique conservé en soft delete. */
  async setPeriodicite(clientId: string, periodiciteId: string | null, user: UtilisateurPerimetre) {
    await this.assurerAcces(clientId, user); // 404 si le client n'existe pas ou est hors périmètre
    const affecteParId = user.id;
    if (periodiciteId) {
      const ref = await this.prisma.periodicite.findFirst({ where: { id: periodiciteId, actif: true } });
      if (!ref) {
        throw new NotFoundException(`Périodicité ${periodiciteId} introuvable`);
      }
    }
    return this.prisma.$transaction(async (tx) => {
      await tx.clientPeriodicite.updateMany({
        where: { clientId, deletedAt: null },
        data: { deletedAt: new Date() },
      });
      if (!periodiciteId) return { clientId, periodicite: null };
      const cree = await tx.clientPeriodicite.create({
        data: { clientId, periodiciteId, affecteParId },
        select: { id: true, periodicite: { select: { code: true, libelle: true } } },
      });
      return { clientId, periodicite: cree };
    });
  }

  async create(dto: CreateClientDto) {
    try {
      const { niveauClass, ...reste } = dto;
      return await this.prisma.client.create({ data: { ...reste, ...donneeNiveau(niveauClass) } });
    } catch (err) {
      throw this.handleUniqueError(err, dto.codeAs400);
    }
  }

  async update(id: string, dto: UpdateClientDto) {
    await this.findOne(id);
    try {
      const { niveauClass, ...reste } = dto;
      return await this.prisma.client.update({ where: { id }, data: { ...reste, ...donneeNiveau(niveauClass) } });
    } catch (err) {
      throw this.handleUniqueError(err, dto.codeAs400);
    }
  }

  async remove(id: string) {
    await this.findOne(id);
    await this.prisma.client.update({ where: { id }, data: { deletedAt: new Date() } });
    return { id, deleted: true };
  }

  private handleUniqueError(err: unknown, codeAs400?: string) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      return new ConflictException(`Un client avec le codeAs400 "${codeAs400}" existe déjà`);
    }
    return err;
  }
}
