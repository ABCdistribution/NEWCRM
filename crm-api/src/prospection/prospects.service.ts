import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PipelineEtape, Prisma, User } from '@crm/database';
import { niveauDepuisAffichage } from '../common/niveau-class.util';
import { PrismaService } from '../prisma/prisma.service';
import { filtreProspectsDuPerimetre } from '../common/perimetre-prospects.util';
import { codesRepresentantsDuPerimetre } from '../common/perimetre-codes.util';
import { perimetreEquipe } from '../common/perimetre-users.util';
import { CreateContactDto, UpdateContactDto } from '../clients/dto/contact.dto';
import {
  filtreModifieDepuis,
  filtreSupprimes,
  lireModifieDepuis,
  selectHorodatage,
  TRI_MODIFIE_DEPUIS,
} from '../common/modifie-depuis';
import {
  CreateAppelDto,
  CreateEmailDto,
  CreateProspectApkDto,
  CreateProspectDto,
  QueryProspectsDto,
  UpdateProspectDto,
} from './dto/prospect.dto';

/** Probabilité (%) par défaut de chaque étape du pipeline — à valider métier. */
export const PROBABILITE_PAR_ETAPE: Record<PipelineEtape, number> = {
  NOUVEAU: 10, // création de la fiche
  CONTACTE: 25, // prise de contact
  PROPOSITION: 50,
  VISITE: 65,
  NEGOCIATION: 80,
  GAGNE: 100,
  PERDU: 0,
};

/** Ordre d'affichage des colonnes du Kanban (suivi du prospect de la fiche au gagné/perdu). */
const ETAPES_ORDONNEES: PipelineEtape[] = [
  'NOUVEAU',
  'CONTACTE',
  'PROPOSITION',
  'VISITE',
  'NEGOCIATION',
  'GAGNE',
  'PERDU',
];

const prospectListSelect = {
  id: true,
  raisonSociale: true,
  enseigne: true,
  ville: true,
  codePostal: true,
  statut: true,
  probabilite: true,
  potentielCaAnnuel: true,
  source: true,
  motifPerte: true,
  niveauClass: true,
  latitude: true,
  longitude: true,
  clientId: true,
  lastActivityAt: true,
  createdAt: true,
  secteur: { select: { id: true, code: true, nom: true } },
  assignedTo: { select: { id: true, displayName: true } },
  dnConcurrence: true,
  dnConcurrenceLe: true,
  dnConcurrencePar: { select: { id: true, displayName: true } },
} satisfies Prisma.ProspectSelect;

/**
 * Prospection & pipeline (module ABC Pilot) : prospects scopés par rôle —
 * chef de secteur : ses secteurs (ou prospects qui lui sont assignés / qu'il a créés) ;
 * directeur régional : sa région ; Direction / ADMIN : tout.
 */
@Injectable()
export class ProspectsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Périmètre de visibilité du rôle sur les prospects (règle partagée : `filtreProspectsDuPerimetre`). */
  scope(user: User): { where: Prisma.ProspectWhereInput; type: 'secteur' | 'region' | 'global' } {
    return filtreProspectsDuPerimetre(user);
  }

  async findAll(user: User, query: QueryProspectsDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const scope = this.scope(user);
    // Synchro incrémentale : prospects modifiés depuis l'instant donné, supprimés logiquement compris. Le périmètre du
    // rôle (`scope.where`) s'applique toujours : un prospect supprimé hors périmètre ne sort pas.
    const depuis = lireModifieDepuis(query.modifieDepuis);

    const where: Prisma.ProspectWhereInput = {
      ...filtreSupprimes(depuis),
      ...filtreModifieDepuis(depuis),
      ...scope.where,
      ...(query.statut ? { statut: query.statut } : {}),
      ...(query.secteur ? { secteurId: query.secteur } : {}),
      ...(query.assignedTo ? { assignedToId: query.assignedTo } : {}),
      ...(query.search
        ? {
            // AND explicite pour ne pas écraser le OR du scoping.
            AND: [
              {
                OR: [
                  { enseigne: { contains: query.search, mode: 'insensitive' } },
                  { raisonSociale: { contains: query.search, mode: 'insensitive' } },
                  { ville: { contains: query.search, mode: 'insensitive' } },
                ],
              },
            ],
          }
        : {}),
    };

    const [data, total] = await Promise.all([
      this.prisma.prospect.findMany({
        where,
        select: depuis ? { ...prospectListSelect, ...selectHorodatage(depuis) } : prospectListSelect,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: depuis ? TRI_MODIFIE_DEPUIS : { lastActivityAt: 'desc' },
      }),
      this.prisma.prospect.count({ where }),
    ]);

    return { data, total, page, limit, scope: { type: scope.type } };
  }

  /** Secteurs que l'utilisateur peut choisir pour un prospect : le périmètre de son rôle, jamais plus. */
  secteursDisponibles(user: User) {
    let where: Prisma.SecteurWhereInput;
    if (user.role === 'CHEF_SECTEUR') {
      where = { OR: [{ managerId: user.id }, { membres: { some: { id: user.id } } }] };
    } else if (user.role === 'DIRECTEUR_REGIONAL') {
      if (!user.regionId) return [];
      where = { regionId: user.regionId };
    } else {
      where = {};
    }
    return this.prisma.secteur.findMany({ where, orderBy: { nom: 'asc' }, select: { id: true, code: true, nom: true } });
  }

  /** Prospects groupés par étape — la vue Kanban d'ABC Pilot. */
  async pipeline(user: User) {
    const scope = this.scope(user);
    const prospects = await this.prisma.prospect.findMany({
      where: { deletedAt: null, ...scope.where },
      select: prospectListSelect,
      orderBy: { lastActivityAt: 'desc' },
    });

    const etapes = ETAPES_ORDONNEES.map((statut) => {
      const rows = prospects.filter((p) => p.statut === statut);
      const valeurPonderee = rows.reduce(
        (somme, p) => somme + (Number(p.potentielCaAnnuel ?? 0) * p.probabilite) / 100,
        0,
      );
      return { statut, total: rows.length, valeurPonderee: Math.round(valeurPonderee), prospects: rows };
    });

    return { etapes, scope: { type: scope.type } };
  }

  /** Fiche prospect — 404 hors du périmètre du rôle (pas de fuite d'existence). */
  async findOne(user: User, id: string) {
    const prospect = await this.prisma.prospect.findFirst({
      where: { id, deletedAt: null, ...this.scope(user).where },
      include: {
        secteur: { select: { id: true, code: true, nom: true } },
        assignedTo: { select: { id: true, displayName: true } },
        createdBy: { select: { id: true, displayName: true } },
        dnConcurrencePar: { select: { id: true, displayName: true } },
        client: { select: { id: true, codeAs400: true, enseigne: true, niveauClass: true } },
        contacts: { where: { deletedAt: null }, orderBy: { createdAt: 'desc' } },
        notes: {
          where: { deletedAt: null },
          orderBy: { createdAt: 'desc' },
          include: { auteur: { select: { id: true, displayName: true } } },
        },
      },
    });
    if (!prospect) throw new NotFoundException(`Prospect ${id} introuvable`);
    return prospect;
  }

  /** Timeline de la fiche : visites de prospection + opportunités, du plus récent au plus ancien. */
  async historique(user: User, id: string) {
    await this.findOne(user, id); // vérifie existence + périmètre

    const [visites, opportunites, appels, emails, etapes, notes] = await Promise.all([
      this.prisma.visite.findMany({
        where: { prospectId: id, deletedAt: null },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          createdAt: true,
          motif: true,
          pmcCommentaire: true,
          promoteur: { select: { id: true, displayName: true } },
        },
      }),
      this.prisma.opportunite.findMany({
        where: { prospectId: id, deletedAt: null },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          createdAt: true,
          type: true,
          statut: true,
          libelle: true,
          valeurEstimee: true,
          dateDebut: true,
          dateFin: true,
        },
      }),
      this.prisma.prospectAppel.findMany({
        where: { prospectId: id, deletedAt: null },
        orderBy: { dateAppel: 'desc' },
        select: {
          id: true,
          dateAppel: true,
          dureeSec: true,
          resultat: true,
          commentaire: true,
          auteur: { select: { id: true, displayName: true } },
        },
      }),
      this.prisma.prospectEmail.findMany({
        where: { prospectId: id, deletedAt: null },
        orderBy: { dateEmail: 'desc' },
        select: {
          id: true,
          dateEmail: true,
          destinataire: true,
          sujet: true,
          commentaire: true,
          auteur: { select: { id: true, displayName: true } },
        },
      }),
      this.prisma.prospectEtape.findMany({
        where: { prospectId: id },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          createdAt: true,
          de: true,
          vers: true,
          commentaire: true,
          auteur: { select: { id: true, displayName: true } },
        },
      }),
      this.prisma.clientNote.findMany({
        where: { prospectId: id, deletedAt: null },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          createdAt: true,
          remarque: true,
          auteur: { select: { id: true, displayName: true } },
        },
      }),
    ]);

    const timeline = [
      ...visites.map((v) => ({ type: 'VISITE' as const, date: v.createdAt, visite: v })),
      ...opportunites.map((o) => ({ type: 'OPPORTUNITE' as const, date: o.createdAt, opportunite: o })),
      ...appels.map((a) => ({ type: 'APPEL' as const, date: a.dateAppel, appel: a })),
      ...emails.map((m) => ({ type: 'EMAIL' as const, date: m.dateEmail, email: m })),
      ...etapes.map((e) => ({ type: 'ETAPE' as const, date: e.createdAt, etape: e })),
      ...notes.map((n) => ({ type: 'NOTE' as const, date: n.createdAt, note: n })),
    ].sort((a, b) => b.date.getTime() - a.date.getTime());

    return { data: timeline, total: timeline.length };
  }

  /** Pièces jointes de la fiche (sans le binaire). */
  async listPiecesJointes(user: User, prospectId: string) {
    await this.findOne(user, prospectId);
    return this.prisma.prospectPieceJointe.findMany({
      where: { prospectId, deletedAt: null },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        nom: true,
        mime: true,
        taille: true,
        createdAt: true,
        auteur: { select: { displayName: true } },
      },
    });
  }

  /** Dépose une pièce jointe (10 Mo max) sur la fiche. */
  async addPieceJointe(
    user: User,
    prospectId: string,
    fichier: { originalname: string; mimetype: string; size: number; buffer: Buffer },
    idApk?: string,
  ) {
    await this.findOne(user, prospectId); // existence + périmètre (404 hors périmètre)
    const select = { id: true, nom: true, taille: true, createdAt: true } as const;

    // Rejeu de la file d'envoi mobile : la pièce jointe existe déjà → on la renvoie sans en créer une autre.
    if (idApk) {
      const existante = await this.prisma.prospectPieceJointe.findUnique({
        where: { idApk },
        select: { ...select, prospectId: true },
      });
      if (existante) return this.reponseRejeuPieceJointe(existante, prospectId);
    }

    if (fichier.size > 10 * 1024 * 1024) {
      throw new BadRequestException('Pièce jointe trop volumineuse (10 Mo maximum).');
    }
    // Tout type est accepté (dont les images image/jpeg, image/png, image/webp envoyées par le mobile).
    let pj: { id: string; nom: string; taille: number; createdAt: Date };
    try {
      pj = await this.prisma.prospectPieceJointe.create({
        data: {
          prospectId,
          auteurId: user.id,
          nom: fichier.originalname,
          mime: fichier.mimetype || 'application/octet-stream',
          taille: fichier.size,
          donnees: Uint8Array.from(fichier.buffer),
          idApk: idApk ?? null,
        },
        select,
      });
    } catch (e) {
      // Deux envois simultanés du même idApk : le second perd la course, on renvoie la pièce du premier.
      if (idApk && e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        const existante = await this.prisma.prospectPieceJointe.findUnique({
          where: { idApk },
          select: { ...select, prospectId: true },
        });
        if (existante) return this.reponseRejeuPieceJointe(existante, prospectId);
      }
      throw e;
    }
    await this.prisma.prospect.update({ where: { id: prospectId }, data: { lastActivityAt: pj.createdAt } });
    return pj;
  }

  /** Rejeu d'un idApk de pièce jointe : même forme qu'une création ; 400 si l'idApk appartient à un autre prospect. */
  private reponseRejeuPieceJointe(
    existante: { id: string; nom: string; taille: number; createdAt: Date; prospectId: string },
    prospectId: string,
  ) {
    if (existante.prospectId !== prospectId) {
      throw new BadRequestException('Cet identifiant idApk est déjà utilisé pour un autre prospect.');
    }
    const { prospectId: _p, ...reponse } = existante;
    return reponse;
  }

  /** Enregistre la DN concurrence du prospect (dernière saisie) — 404 hors périmètre ; rejouer = même valeur. */
  async setDnConcurrence(user: User, prospectId: string, dnConcurrence: number) {
    await this.findOne(user, prospectId); // existence + périmètre du rôle
    const p = await this.prisma.prospect.update({
      where: { id: prospectId },
      data: { dnConcurrence, dnConcurrenceLe: new Date(), dnConcurrenceParId: user.id },
      select: {
        dnConcurrence: true,
        dnConcurrenceLe: true,
        dnConcurrencePar: { select: { id: true, displayName: true } },
      },
    });
    return { dnConcurrence: p.dnConcurrence, dnConcurrenceLe: p.dnConcurrenceLe, par: p.dnConcurrencePar };
  }

  /** Binaire d'une pièce jointe (pour le téléchargement). */
  async getPieceJointe(user: User, prospectId: string, pjId: string) {
    await this.findOne(user, prospectId);
    const pj = await this.prisma.prospectPieceJointe.findFirst({
      where: { id: pjId, prospectId, deletedAt: null },
    });
    if (!pj) throw new NotFoundException(`Pièce jointe ${pjId} introuvable`);
    return pj;
  }

  /** Supprime (logiquement) une pièce jointe. */
  async removePieceJointe(user: User, prospectId: string, pjId: string) {
    await this.getPieceJointe(user, prospectId, pjId);
    await this.prisma.prospectPieceJointe.update({ where: { id: pjId }, data: { deletedAt: new Date() } });
    return { id: pjId, supprime: true };
  }

  /** Ajoute une note à la fiche prospect (timeline). */
  async addNote(user: User, prospectId: string, remarque: string, idApk?: string) {
    await this.findOne(user, prospectId);
    // Rejeu de l'outbox mobile : la note existe déjà → on la renvoie.
    if (idApk) {
      const existante = await this.prisma.clientNote.findFirst({
        where: { prospectId, idApk, deletedAt: null },
        select: { id: true, remarque: true, createdAt: true },
      });
      if (existante) return existante;
    }
    const note = await this.prisma.clientNote.create({
      data: { prospectId, remarque: remarque.trim(), auteurId: user.id, idApk: idApk ?? null },
      select: { id: true, remarque: true, createdAt: true },
    });
    await this.prisma.prospect.update({ where: { id: prospectId }, data: { lastActivityAt: note.createdAt } });
    return note;
  }

  /** Journalise un appel passé au prospect (mobile) — idempotent par idApk. */
  async createAppel(user: User, prospectId: string, dto: CreateAppelDto) {
    await this.findOne(user, prospectId); // vérifie existence + périmètre du rôle

    if (dto.idApk) {
      const existant = await this.prisma.prospectAppel.findUnique({ where: { idApk: dto.idApk } });
      if (existant) return { id: existant.id, idApk: dto.idApk, dejaSynchronise: true };
    }

    const appel = await this.prisma.prospectAppel.create({
      data: {
        prospectId,
        auteurId: user.id,
        dateAppel: dto.dateAppel ? new Date(dto.dateAppel) : new Date(),
        dureeSec: dto.dureeSec ?? null,
        resultat: dto.resultat ?? 'REPONDU',
        commentaire: dto.commentaire?.trim() || null,
        idApk: dto.idApk ?? null,
      },
      select: { id: true, dateAppel: true, resultat: true },
    });
    // Un appel est une activité : la fiche remonte dans les listes triées.
    await this.prisma.prospect.update({
      where: { id: prospectId },
      data: { lastActivityAt: appel.dateAppel },
    });
    return { ...appel, dejaSynchronise: false };
  }

  /** Journalise un email envoyé au prospect — idempotent par idApk. */
  async createEmail(user: User, prospectId: string, dto: CreateEmailDto) {
    await this.findOne(user, prospectId); // vérifie existence + périmètre du rôle

    if (dto.idApk) {
      const existant = await this.prisma.prospectEmail.findUnique({ where: { idApk: dto.idApk } });
      if (existant) return { id: existant.id, idApk: dto.idApk, dejaSynchronise: true };
    }

    const email = await this.prisma.prospectEmail.create({
      data: {
        prospectId,
        auteurId: user.id,
        dateEmail: dto.dateEmail ? new Date(dto.dateEmail) : new Date(),
        destinataire: dto.destinataire?.trim() || null,
        sujet: dto.sujet?.trim() || null,
        commentaire: dto.commentaire?.trim() || null,
        idApk: dto.idApk ?? null,
      },
      select: { id: true, dateEmail: true },
    });
    await this.prisma.prospect.update({
      where: { id: prospectId },
      data: { lastActivityAt: email.dateEmail },
    });
    return { ...email, dejaSynchronise: false };
  }

  /**
   * Le secteur et le responsable d'un prospect (création ou modification) restent dans le périmètre de l'appelant : secteur parmi
   * `secteursDisponibles` (CS : les siens, DR : sa région), responsable = lui-même ou un membre de son équipe.
   * ADMIN : aucune restriction. Hors périmètre : 404, comme un identifiant inexistant.
   */
  private async verifierPerimetreAffectation(
    user: User,
    dto: { secteurId?: string | null; assignedToId?: string | null },
  ): Promise<void> {
    if (user.role === 'ADMIN') return;
    if (dto.secteurId) {
      const secteurs = await this.secteursDisponibles(user);
      if (!secteurs.some((s) => s.id === dto.secteurId)) {
        throw new NotFoundException('Secteur introuvable dans votre périmètre');
      }
    }
    if (dto.assignedToId && dto.assignedToId !== user.id) {
      const perimetre = perimetreEquipe(user);
      const cible = perimetre
        ? await this.prisma.user.findFirst({
            where: { AND: [{ id: dto.assignedToId, isActive: true }, perimetre] },
            select: { id: true },
          })
        : null;
      if (!cible) throw new NotFoundException('Responsable introuvable dans votre périmètre');
    }
  }

  async create(user: User, dto: CreateProspectDto, idApk?: string) {
    await this.verifierPerimetreAffectation(user, dto);
    const statut = dto.statut ?? 'NOUVEAU';
    return this.prisma.prospect.create({
      data: {
        raisonSociale: dto.raisonSociale.trim(),
        enseigne: dto.enseigne.trim(),
        adresse1: dto.adresse1?.trim() || null,
        codePostal: dto.codePostal?.trim() || null,
        ville: dto.ville?.trim() || null,
        telephone: dto.telephone?.trim() || null,
        email: dto.email?.trim() || null,
        secteurId: dto.secteurId ?? null,
        assignedToId: dto.assignedToId ?? user.id,
        createdById: user.id,
        statut,
        probabilite: dto.probabilite ?? PROBABILITE_PAR_ETAPE[statut],
        potentielCaAnnuel: dto.potentielCaAnnuel ?? null,
        source: dto.source ?? null,
        niveauClass: niveauDepuisAffichage(dto.niveauClass) ?? null,
        idApk: idApk ?? null,
      },
      select: prospectListSelect,
    });
  }

  /** Création depuis le mobile — idempotente par idApk (l'outbox peut rejouer). */
  async createApk(user: User, dto: CreateProspectApkDto) {
    const rejeu = async () => {
      const existant = await this.prisma.prospect.findUnique({
        where: { idApk: dto.idApk },
        select: { id: true, createdById: true },
      });
      if (!existant) return null;
      // Un idApk déjà pris par un autre utilisateur n'est jamais renvoyé (ni son id) : conflit.
      if (existant.createdById !== user.id) throw new ConflictException('idApk déjà utilisé par un autre utilisateur');
      return { id: existant.id, idApk: dto.idApk, dejaSynchronise: true };
    };
    const deja = await rejeu();
    if (deja) return deja;
    try {
      const cree = await this.create(user, dto, dto.idApk);
      return { id: cree.id, idApk: dto.idApk, dejaSynchronise: false };
    } catch (err) {
      // Deux rejeux simultanés : le second heurte l'unicité de idApk, on renvoie le prospect déjà créé.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        const concurrent = await rejeu();
        if (concurrent) return concurrent;
      }
      throw err;
    }
  }

  async update(user: User, id: string, dto: UpdateProspectDto) {
    const prospect = await this.findOne(user, id);
    // Mêmes contrôles qu'à la création : on ne peut pas rattacher un prospect à un secteur ou à un responsable hors périmètre.
    await this.verifierPerimetreAffectation(user, dto);

    // Changement d'étape : la probabilité par défaut de la nouvelle étape
    // s'applique, sauf probabilité explicitement fournie.
    const changeEtape = dto.statut && dto.statut !== prospect.statut;
    if (dto.statut === 'PERDU' && !dto.motifPerte && !prospect.motifPerte) {
      throw new BadRequestException('motifPerte est requis pour passer un prospect en PERDU');
    }

    // Trace du pipeline : chaque changement d'étape nourrit la timeline.
    if (changeEtape) {
      await this.prisma.prospectEtape.create({
        data: { prospectId: id, auteurId: user.id, de: prospect.statut, vers: dto.statut!, commentaire: dto.motifPerte ?? null },
      });
    }
    return this.prisma.prospect.update({
      where: { id },
      data: {
        ...(dto.raisonSociale !== undefined ? { raisonSociale: dto.raisonSociale.trim() } : {}),
        ...(dto.enseigne !== undefined ? { enseigne: dto.enseigne.trim() } : {}),
        ...(dto.adresse1 !== undefined ? { adresse1: dto.adresse1?.trim() || null } : {}),
        ...(dto.codePostal !== undefined ? { codePostal: dto.codePostal?.trim() || null } : {}),
        ...(dto.ville !== undefined ? { ville: dto.ville?.trim() || null } : {}),
        ...(dto.telephone !== undefined ? { telephone: dto.telephone?.trim() || null } : {}),
        ...(dto.email !== undefined ? { email: dto.email?.trim() || null } : {}),
        ...(dto.secteurId !== undefined ? { secteurId: dto.secteurId } : {}),
        ...(dto.assignedToId !== undefined ? { assignedToId: dto.assignedToId } : {}),
        ...(dto.statut !== undefined ? { statut: dto.statut } : {}),
        ...(dto.probabilite !== undefined
          ? { probabilite: dto.probabilite }
          : changeEtape
            ? { probabilite: PROBABILITE_PAR_ETAPE[dto.statut!] }
            : {}),
        ...(dto.potentielCaAnnuel !== undefined ? { potentielCaAnnuel: dto.potentielCaAnnuel } : {}),
        ...(dto.source !== undefined ? { source: dto.source } : {}),
        ...(dto.motifPerte !== undefined ? { motifPerte: dto.motifPerte } : {}),
        lastActivityAt: new Date(),
      },
      select: prospectListSelect,
    });
  }

  async remove(user: User, id: string) {
    await this.findOne(user, id);
    await this.prisma.prospect.update({ where: { id }, data: { deletedAt: new Date() } });
    return { id, supprime: true };
  }

  /**
   * Conversion Prospect → Client (idempotente) : crée le Client à partir des
   * champs du prospect, y rattache contacts / notes / visites / opportunités,
   * passe le statut à GAGNE et pose clientId.
   * Le codeAs400 provisoire (PRSP-xxxxxxxx) sera remplacé par le vrai code
   * ERP au premier import AS400 le concernant (arbitrage admin).
   */
  async convert(user: User, id: string, commercialId?: string) {
    const prospect = await this.findOne(user, id);

    if (prospect.clientId) {
      const client = await this.prisma.client.findUnique({ where: { id: prospect.clientId } });
      return { clientId: prospect.clientId, client, dejaConverti: true };
    }

    if (!commercialId) {
      throw new BadRequestException('Choisissez le commercial (promoteur) à rattacher au nouveau client');
    }
    const photoContrat = await this.prisma.prospectPieceJointe.findFirst({
      where: { prospectId: id, deletedAt: null, mime: { startsWith: 'image/' } },
      select: { id: true },
    });
    if (!photoContrat) {
      throw new BadRequestException('Ajoutez la photo du contrat signé avant de passer le prospect en gagné');
    }
    const commercial = await this.commercialDuPerimetre(user, commercialId);

    let client;
    try {
      client = await this.prisma.$transaction(async (tx) => {
        const cree = await tx.client.create({
          data: {
            codeAs400: `PRSP-${prospect.id.slice(0, 8).toUpperCase()}`,
            enseigne: prospect.enseigne,
            raisonSociale: prospect.raisonSociale,
            adresse1: prospect.adresse1,
            codePostal: prospect.codePostal,
            ville: prospect.ville,
            tel1: prospect.telephone,
            email: prospect.email,
            secteurId: prospect.secteurId,
            niveauClass: prospect.niveauClass,
            creeParId: user.id,
            idCommercial1: commercial.idRepr,
            commerciaux: { connect: { id: commercial.id } },
          },
      });
      // Rattache les satellites au nouveau client. La contrainte « client OU prospect »
      // impose de basculer le lien ; l'historique reste traçable via prospect.clientId.
      await tx.clientContact.updateMany({ where: { prospectId: id }, data: { clientId: cree.id, prospectId: null } });
      await tx.clientNote.updateMany({ where: { prospectId: id }, data: { clientId: cree.id, prospectId: null } });
      await tx.visite.updateMany({ where: { prospectId: id }, data: { clientId: cree.id, prospectId: null } });
      await tx.opportunite.updateMany({ where: { prospectId: id }, data: { clientId: cree.id, prospectId: null } });
      await tx.prospect.update({
        where: { id },
        data: { statut: 'GAGNE', probabilite: 100, clientId: cree.id, lastActivityAt: new Date() },
      });
      return cree;
      });
    } catch (e) {
      // Double clic / deux appareils : la 2e conversion échoue sur le codeAs400 provisoire unique (P2002). On relit le
      // prospect : s'il vient d'être converti, la réponse est idempotente (dejaConverti) au lieu d'une erreur 500.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        const relu = await this.prisma.prospect.findUnique({ where: { id }, select: { clientId: true } });
        if (relu?.clientId) {
          const existant = await this.prisma.client.findUnique({ where: { id: relu.clientId } });
          return { clientId: relu.clientId, client: existant, dejaConverti: true };
        }
      }
      throw e;
    }

    return { clientId: client.id, client, dejaConverti: false };
  }

  /** Promoteurs (COMMERCIAL actifs avec code représentant) que l'appelant peut choisir à la conversion. */
  async commerciauxAssignables(user: User) {
    const codes = await codesRepresentantsDuPerimetre(this.prisma, user);
    if (codes !== null && codes.length === 0) return [];
    return this.prisma.user.findMany({
      where: {
        role: 'COMMERCIAL',
        isActive: true,
        idRepr: codes === null ? { not: null } : { in: codes },
      },
      select: { id: true, displayName: true, idRepr: true },
      orderBy: { displayName: 'asc' },
    });
  }

  /** Valide le promoteur choisi : existant, actif, COMMERCIAL, avec code représentant, dans le périmètre de l'appelant. */
  private async commercialDuPerimetre(user: User, commercialId: string): Promise<{ id: string; idRepr: string }> {
    const c = await this.prisma.user.findUnique({
      where: { id: commercialId },
      select: { id: true, role: true, isActive: true, idRepr: true },
    });
    if (!c || c.role !== 'COMMERCIAL' || !c.isActive) {
      throw new NotFoundException('Commercial introuvable (il doit être un promoteur actif)');
    }
    if (!c.idRepr) throw new BadRequestException("Ce commercial n'a pas de code représentant");
    const codes = await codesRepresentantsDuPerimetre(this.prisma, user);
    if (codes !== null && !codes.includes(c.idRepr)) {
      throw new ForbiddenException("Ce commercial n'appartient pas à votre périmètre");
    }
    return { id: c.id, idRepr: c.idRepr };
  }

  // --- Contacts nommés du prospect (rattachés au client à la conversion) ---

  async addContact(user: User, prospectId: string, dto: CreateContactDto) {
    await this.findOne(user, prospectId);
    const contact = await this.prisma.clientContact.create({ data: { ...dto, prospectId, creeParId: user.id } });
    await this.prisma.prospect.update({ where: { id: prospectId }, data: { lastActivityAt: new Date() } });
    return contact;
  }

  async updateContact(user: User, prospectId: string, contactId: string, dto: UpdateContactDto) {
    await this.findOne(user, prospectId);
    const contact = await this.prisma.clientContact.findFirst({ where: { id: contactId, prospectId, deletedAt: null } });
    if (!contact) throw new NotFoundException(`Contact ${contactId} introuvable pour ce prospect`);
    return this.prisma.clientContact.update({ where: { id: contactId }, data: dto });
  }

  async removeContact(user: User, prospectId: string, contactId: string) {
    await this.findOne(user, prospectId);
    const contact = await this.prisma.clientContact.findFirst({ where: { id: contactId, prospectId, deletedAt: null } });
    if (!contact) throw new NotFoundException(`Contact ${contactId} introuvable pour ce prospect`);
    await this.prisma.clientContact.update({ where: { id: contactId }, data: { deletedAt: new Date() } });
    return { id: contactId, deleted: true };
  }
}
