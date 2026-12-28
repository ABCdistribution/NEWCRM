import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, Role } from '@crm/database';
import { PrismaService } from '../prisma/prisma.service';
import { perimetreEquipe } from '../common/perimetre-users.util';
import { filtreClientsDuPerimetre } from '../common/perimetre-clients.util';
import { SQL_SANS_WEB_NI_SAV } from '../common/commandes-appli.util';
import { idReprVariants } from '../common/id-repr.util';
import { LogistiqueService } from '../logistique/logistique.service';
import { EtatLivraisonMagasin, etatLivraisonMagasin } from './livraison-magasin.util';

/** Appelant authentifié (sous-ensemble de User). */
export type Appelant = { id: string; role: string; regionId?: string | null; idRepr?: string | null };

/** Lundi (minuit local) de la semaine contenant `d`. */
function mondayOf(d: Date): Date {
  const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return monday;
}

/** yyyy-mm-dd (composantes locales). */
function isoDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

@Injectable()
export class PlanningsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly logistique: LogistiqueService,
  ) {}

  /**
   * Vérifie que `me` peut agir sur le planning du promoteur `promoteurId`.
   *  - lecture : ADMIN / DIRECTION (tout), CS / DR (promoteurs de leur périmètre), COMMERCIAL (le sien uniquement) ;
   *    autres rôles : 403 ;
   *  - écriture : ADMIN / DIRECTION (tout), CS / DR (promoteurs de leur périmètre) ; le COMMERCIAL n'écrit jamais.
   * Hors périmètre : 404 (on ne révèle pas l'existence de l'utilisateur).
   */
  async verifierAcces(me: Appelant, promoteurId: string, ecriture: boolean): Promise<void> {
    if (me.role === Role.COMMERCIAL) {
      if (ecriture) throw new ForbiddenException('Le planning est géré par votre chef de secteur ou votre directeur régional');
      if (promoteurId !== me.id) throw new ForbiddenException('Un commercial ne consulte que son propre planning');
      return;
    }
    const perimetre = perimetreEquipe(me);
    if (!perimetre) throw new ForbiddenException("Accès aux plannings réservé à l'encadrement");
    if (me.role === Role.ADMIN || me.role === Role.DIRECTION) return;
    const cible = await this.prisma.user.findFirst({
      where: { AND: [{ id: promoteurId }, perimetre, ...(ecriture ? [{ role: Role.COMMERCIAL }] : [])] },
      select: { id: true },
    });
    if (!cible) throw new NotFoundException('Promoteur introuvable dans votre périmètre');
  }

  /** Filtre `promoteur` Prisma pour les lectures transverses (`{}` = pas de filtre, ADMIN / DIRECTION). */
  private filtrePromoteur(me: Appelant) {
    const perimetre = perimetreEquipe(me);
    if (!perimetre) throw new ForbiddenException("Accès aux plannings réservé à l'encadrement");
    return Object.keys(perimetre).length === 0 ? {} : { promoteur: perimetre };
  }

  /**
   * Matérialise les occurrences des règles de récurrence actives du promoteur
   * sur [debut, fin). Idempotent : ne crée jamais deux visites du même magasin
   * le même jour (règle ou saisie manuelle confondues).
   */
  async ensureOccurrences(promoteurId: string, debut: Date, fin: Date): Promise<void> {
    const regles = await this.prisma.plannification.findMany({
      where: {
        promoteurId,
        deletedAt: null,
        dateDebut: { lt: fin },
        OR: [{ dateFin: null }, { dateFin: { gte: debut } }],
      },
      select: { id: true, clientId: true, jours: true, recurrence: true, dateDebut: true, dateFin: true },
    });
    if (regles.length === 0) return;

    // Visites déjà présentes sur la période (clé client|jour), toutes origines confondues.
    const existants = await this.prisma.planning.findMany({
      where: { promoteurId, deletedAt: null, datePassage: { gte: debut, lt: fin } },
      select: { clientId: true, datePassage: true },
    });
    const occupe = new Set(existants.map((p) => `${p.clientId}|${isoDay(new Date(p.datePassage))}`));

    const aCreer: { promoteurId: string; clientId: string; datePassage: Date; plannificationId: string }[] = [];
    const WEEK_MS = 7 * 24 * 3600 * 1000;
    // Bornes en jours calendaires (évite les décalages UTC/local sur les minuits).
    const debutIso = isoDay(new Date(debut));
    const finIso = isoDay(new Date(fin));

    for (const regle of regles) {
      const joursSet = new Set(
        regle.jours
          .split(',')
          .map((s) => Number(s.trim()))
          .filter((n) => n >= 1 && n <= 6),
      );
      if (joursSet.size === 0) continue;

      const ancre = mondayOf(new Date(regle.dateDebut));
      // Parcourt les semaines couvrant la période demandée.
      for (let lundi = mondayOf(new Date(debut)); lundi < fin; lundi = new Date(lundi.getTime() + WEEK_MS)) {
        const ecartSemaines = Math.round((lundi.getTime() - ancre.getTime()) / WEEK_MS);
        if (ecartSemaines < 0 || ecartSemaines % regle.recurrence !== 0) continue;

        for (const jour of joursSet) {
          const date = new Date(lundi);
          date.setDate(date.getDate() + (jour - 1));
          const dayIso = isoDay(date);
          // Comparaisons en jours calendaires (yyyy-mm-dd, ordre lexicographique).
          if (dayIso < debutIso || dayIso >= finIso) continue;
          if (dayIso < isoDay(new Date(regle.dateDebut))) continue;
          if (regle.dateFin && dayIso > isoDay(new Date(regle.dateFin))) continue;

          const cle = `${regle.clientId}|${dayIso}`;
          if (occupe.has(cle)) continue;
          occupe.add(cle);
          aCreer.push({
            promoteurId,
            clientId: regle.clientId,
            datePassage: new Date(isoDay(date)), // minuit UTC, cohérent avec la saisie manuelle
            plannificationId: regle.id,
          });
        }
      }
    }

    if (aCreer.length > 0) {
      await this.prisma.planning.createMany({ data: aCreer });
    }
  }

  /** Visites planifiées d'un promoteur sur une période (bornes ISO, fin exclue). */
  /** Visites planifiées à venir (non faites) d'un magasin — pour le suivi encadrement. */
  async findAVenirPourClient(me: Appelant, clientId: string) {
    const aujourdhui = new Date();
    aujourdhui.setHours(0, 0, 0, 0);
    return this.prisma.planning.findMany({
      where: { clientId, deletedAt: null, fait: false, datePassage: { gte: aujourdhui }, ...this.filtrePromoteur(me) },
      orderBy: { datePassage: 'asc' },
      take: 10,
      select: {
        id: true,
        datePassage: true,
        promoteur: { select: { id: true, displayName: true } },
      },
    });
  }

  async findPeriode(me: Appelant, promoteurId: string, debut: Date, fin: Date) {
    await this.verifierAcces(me, promoteurId, false);
    await this.ensureOccurrences(promoteurId, debut, fin);
    const lignes = await this.prisma.planning.findMany({
      where: { promoteurId, deletedAt: null, datePassage: { gte: debut, lt: fin } },
      orderBy: { datePassage: 'asc' },
      select: {
        id: true,
        datePassage: true,
        fait: true,
        raison: true,
        note: true,
        plannificationId: true,
        client: { select: { id: true, codeAs400: true, enseigne: true, ville: true, niveauClass: true } },
      },
    });
    const etats = await this.visitesDeLaSemaine(promoteurId, lignes.map((l) => ({ ...l, clientId: l.client.id })), debut, fin);
    const livraisons = await this.etatsLivraison([...new Set(lignes.map((l) => l.client.id))]);
    return lignes.map((l) => ({ ...l, ...etats.get(l.id), livraison: livraisons[l.client.id] ?? null }));
  }

  /**
   * Couleur des lignes non pointées, d'après les visites de la même semaine (visites PEM exclues), comme dans l'ancien
   * CRM : `faiteParVisite` = le promoteur est passé un autre jour (une visite ne couvre qu'une ligne) ; sinon
   * `faitParAutre` = un autre promoteur a visité le magasin.
   */
  private async visitesDeLaSemaine(
    promoteurId: string,
    lignes: { id: string; clientId: string; fait: boolean; datePassage: Date }[],
    debut: Date,
    fin: Date,
  ): Promise<Map<string, { faiteParVisite: boolean; faitParAutre: boolean; faitPar: string | null }>> {
    const resultat = new Map<string, { faiteParVisite: boolean; faitParAutre: boolean; faitPar: string | null }>();
    if (!lignes.length) return resultat;
    const apres = mondayOf(fin);
    apres.setDate(apres.getDate() + 7);
    const visites = await this.prisma.visite.findMany({
      where: {
        clientId: { in: [...new Set(lignes.map((l) => l.clientId))] },
        deletedAt: null,
        pem: false,
        createdAt: { gte: mondayOf(debut), lt: apres },
      },
      select: { clientId: true, promoteurId: true, createdAt: true, promoteur: { select: { displayName: true } } },
    });
    const cle = (clientId: string | null, d: Date) => `${clientId}|${isoDay(mondayOf(d))}`;
    const miennes = new Map<string, number>();
    const autres = new Map<string, Set<string>>();
    for (const v of visites) {
      const k = cle(v.clientId, v.createdAt);
      if (v.promoteurId === promoteurId) miennes.set(k, (miennes.get(k) ?? 0) + 1);
      else autres.set(k, (autres.get(k) ?? new Set()).add(v.promoteur.displayName));
    }
    // Les lignes déjà pointées consomment d'abord leur visite.
    for (const l of lignes) {
      const k = cle(l.clientId, l.datePassage);
      if (l.fait && miennes.has(k)) miennes.set(k, miennes.get(k)! - 1);
    }
    for (const l of lignes) {
      if (l.fait) continue;
      const k = cle(l.clientId, l.datePassage);
      const reste = miennes.get(k) ?? 0;
      if (reste > 0) miennes.set(k, reste - 1);
      const noms = reste > 0 ? undefined : autres.get(k);
      resultat.set(l.id, { faiteParVisite: reste > 0, faitParAutre: !!noms, faitPar: noms ? [...noms].join(', ') : null });
    }
    return resultat;
  }

  /**
   * État de livraison de la dernière commande (hors web, SAV et annulées) de chaque magasin du promoteur : son
   * portefeuille et les magasins déjà planifiés sur la période. Un magasin sans information est absent du résultat.
   */
  async livraisonsMagasins(me: Appelant, promoteurId: string, debut: Date, fin: Date): Promise<Record<string, EtatLivraisonMagasin>> {
    await this.verifierAcces(me, promoteurId, false);
    const promoteur = await this.prisma.user.findUnique({ where: { id: promoteurId }, select: { idRepr: true } });
    const codes = promoteur?.idRepr ? idReprVariants(promoteur.idRepr) : [];
    const [portefeuille, planifies] = await Promise.all([
      codes.length
        ? this.prisma.client.findMany({
            where: { deletedAt: null, OR: [{ idCommercial1: { in: codes } }, { idCommercial2: { in: codes } }] },
            select: { id: true },
          })
        : Promise.resolve([]),
      this.prisma.planning.findMany({
        where: { promoteurId, deletedAt: null, datePassage: { gte: debut, lt: fin } },
        select: { clientId: true },
      }),
    ]);
    return this.etatsLivraison([...new Set([...portefeuille.map((c) => c.id), ...planifies.map((p) => p.clientId)])]);
  }

  /** État de livraison par magasin (absent = pas d'information). L'appelant a déjà contrôlé le périmètre. */
  private async etatsLivraison(ids: string[]): Promise<Record<string, EtatLivraisonMagasin>> {
    if (!ids.length) return {};
    const dernieres = await this.prisma.$queryRaw<{ clientId: string; numero: string; dateCommande: Date | null; livreeAdv: boolean }[]>`
      SELECT DISTINCT ON (co."clientId") co."clientId", co.numero, co."dateCommande",
        (co."statutLivraison"::text = 'LIVREE') AS "livreeAdv"
      FROM commandes co
      WHERE co."clientId" IN (${Prisma.join(ids.map((id) => Prisma.sql`${id}::uuid`))})
        AND co."dateAnnulation" IS NULL
        ${SQL_SANS_WEB_NI_SAV}
      ORDER BY co."clientId", co."dateCommande" DESC NULLS LAST, co.numero DESC`;
    const livraisons = await this.logistique.livraisonsParNumeros(dernieres.map((c) => c.numero));
    // DeliveryFlow sort de son périmètre les livraisons anciennes (`horsPerimetreAt`) : une commande déjà livrée le reste.
    const anciennes = new Set(
      (
        await this.prisma.suiviLogistique.findMany({
          where: { numeroErp: { in: dernieres.map((c) => c.numero).filter((n) => !livraisons.has(n)) }, groupeStatut: 'DELIVERED' },
          select: { numeroErp: true },
        })
      ).map((l) => l.numeroErp),
    );
    const resultat: Record<string, EtatLivraisonMagasin> = {};
    for (const c of dernieres) {
      // « Livrée » saisi par l'ADV ou suivi ancien : la commande est arrivée.
      const etat = c.livreeAdv || anciennes.has(c.numero)
        ? ({ etat: 'LIVRE', datePrevue: null } as const)
        : etatLivraisonMagasin(c.dateCommande, livraisons.get(c.numero));
      if (etat) resultat[c.clientId] = etat;
    }
    return resultat;
  }

  /**
   * Planifie une visite ponctuelle chez un magasin, pour un promoteur du périmètre de l'appelant (encadrement).
   * Le magasin doit lui aussi être dans le périmètre de l'appelant (hors périmètre = 404). Refuse le doublon même
   * client / même jour pour ce promoteur (409).
   * Idempotent par `idApk` (app mobile : rejeu de l'outbox) : la ligne déjà créée est renvoyée avec
   * `dejaSynchronise: true` ; un idApk réutilisé pour une autre cible répond 409.
   */
  async create(
    me: Appelant,
    promoteurId: string,
    clientId: string,
    datePassage: Date,
    options: { idApk?: string; note?: string } = {},
  ) {
    await this.verifierAcces(me, promoteurId, true);
    const select = {
      id: true,
      datePassage: true,
      fait: true,
      note: true,
      client: { select: { id: true, enseigne: true, ville: true, niveauClass: true } },
    } satisfies Prisma.PlanningSelect;

    // Rejeu : avant tout autre contrôle (la ligne existe déjà, le doublon jour/magasin serait pris pour un conflit).
    if (options.idApk) {
      const existante = await this.prisma.planning.findUnique({
        where: { idApk: options.idApk },
        select: { promoteurId: true, clientId: true, ...select },
      });
      if (existante) {
        if (existante.promoteurId !== promoteurId || existante.clientId !== clientId) {
          throw new ConflictException('idApk déjà utilisé pour une autre visite planifiée');
        }
        const { promoteurId: _p, clientId: _c, ...ligne } = existante;
        void _p;
        void _c;
        return { ...ligne, dejaSynchronise: true };
      }
    }

    if (Number.isNaN(datePassage.getTime())) {
      throw new BadRequestException('Date invalide');
    }
    const [promoteur, client] = await Promise.all([
      this.prisma.user.findFirst({ where: { id: promoteurId, isActive: true } }),
      this.prisma.client.findFirst({
        where: {
          id: clientId,
          deletedAt: null,
          ...(await filtreClientsDuPerimetre(this.prisma, { ...me, idRepr: me.idRepr ?? null })),
        },
      }),
    ]);
    if (!promoteur) throw new NotFoundException('Promoteur introuvable');
    if (!client) throw new NotFoundException('Client introuvable');

    await this.verifieDoublon(promoteurId, clientId, datePassage);

    try {
      const cree = await this.prisma.planning.create({
        data: { promoteurId, clientId, datePassage, note: options.note?.trim() || null, idApk: options.idApk ?? null },
        select,
      });
      return { ...cree, dejaSynchronise: false };
    } catch (err) {
      // Deux rejeux simultanés : le second heurte l'unicité de idApk, on renvoie la ligne déjà créée.
      if (options.idApk && err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        const existante = await this.prisma.planning.findUnique({
          where: { idApk: options.idApk },
          select: { promoteurId: true, clientId: true, ...select },
        });
        if (existante && existante.promoteurId === promoteurId && existante.clientId === clientId) {
          const { promoteurId: _p, clientId: _c, ...ligne } = existante;
          void _p;
          void _c;
          return { ...ligne, dejaSynchronise: true };
        }
      }
      throw err;
    }
  }

  /** Déplace une visite planifiée vers une autre date (même garde anti-doublon). */
  async move(me: Appelant, id: string, datePassage: Date) {
    if (Number.isNaN(datePassage.getTime())) {
      throw new BadRequestException('Date invalide');
    }
    const planning = await this.prisma.planning.findFirst({ where: { id, deletedAt: null } });
    if (!planning) throw new NotFoundException('Visite planifiée introuvable');
    await this.verifierAcces(me, planning.promoteurId, true);
    if (planning.fait) throw new ConflictException('Visite déjà effectuée — non déplaçable');

    await this.verifieDoublon(planning.promoteurId, planning.clientId, datePassage, id);

    return this.prisma.planning.update({
      where: { id },
      data: { datePassage },
      select: { id: true, datePassage: true },
    });
  }

  /** Retire une visite planifiée (soft delete). */
  async remove(me: Appelant, id: string) {
    const planning = await this.prisma.planning.findFirst({ where: { id, deletedAt: null } });
    if (!planning) throw new NotFoundException('Visite planifiée introuvable');
    await this.verifierAcces(me, planning.promoteurId, true);
    await this.prisma.planning.update({ where: { id }, data: { deletedAt: new Date() } });
    return { id, deleted: true };
  }

  private async verifieDoublon(
    promoteurId: string,
    clientId: string,
    datePassage: Date,
    exceptId?: string,
  ): Promise<void> {
    const jourDebut = new Date(datePassage.getFullYear(), datePassage.getMonth(), datePassage.getDate());
    const jourFin = new Date(jourDebut);
    jourFin.setDate(jourFin.getDate() + 1);
    const doublon = await this.prisma.planning.findFirst({
      where: {
        ...(exceptId ? { id: { not: exceptId } } : {}),
        promoteurId,
        clientId,
        deletedAt: null,
        datePassage: { gte: jourDebut, lt: jourFin },
      },
    });
    if (doublon) {
      throw new ConflictException('Ce magasin est déjà planifié ce jour-là pour ce promoteur');
    }
  }

  // --- Règles de récurrence (plannifications) ----------------------------

  /** Règles actives d'un promoteur, avec le magasin. */
  async listRegles(me: Appelant, promoteurId: string) {
    await this.verifierAcces(me, promoteurId, false);
    return this.prisma.plannification.findMany({
      where: { promoteurId, deletedAt: null },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        jours: true,
        recurrence: true,
        dateDebut: true,
        dateFin: true,
        client: { select: { id: true, enseigne: true, ville: true, niveauClass: true } },
      },
    });
  }

  /** Crée une règle de récurrence (magasin × jours × fréquence). */
  async createRegle(
    me: Appelant,
    promoteurId: string,
    clientId: string,
    jours: number[],
    recurrence: number,
    dateDebut: Date,
  ) {
    await this.verifierAcces(me, promoteurId, true);
    const joursValides = [...new Set(jours)].filter((j) => j >= 1 && j <= 6).sort();
    if (joursValides.length === 0) throw new BadRequestException('Au moins un jour de semaine requis');
    if (!(recurrence >= 1 && recurrence <= 8)) throw new BadRequestException('Fréquence invalide (1 à 8 semaines)');
    if (Number.isNaN(dateDebut.getTime())) throw new BadRequestException('Date de début invalide');

    const [promoteur, client] = await Promise.all([
      this.prisma.user.findFirst({ where: { id: promoteurId, isActive: true } }),
      this.prisma.client.findFirst({ where: { id: clientId, deletedAt: null } }),
    ]);
    if (!promoteur) throw new NotFoundException('Promoteur introuvable');
    if (!client) throw new NotFoundException('Client introuvable');

    const existante = await this.prisma.plannification.findFirst({
      where: { promoteurId, clientId, deletedAt: null },
    });
    if (existante) {
      throw new ConflictException('Une récurrence existe déjà pour ce magasin (la supprimer avant d\'en créer une autre)');
    }

    return this.prisma.plannification.create({
      data: { promoteurId, clientId, jours: joursValides.join(','), recurrence, dateDebut },
      select: { id: true, jours: true, recurrence: true, dateDebut: true },
    });
  }

  /** Supprime une règle + ses occurrences futures non réalisées. */
  async removeRegle(me: Appelant, id: string) {
    const regle = await this.prisma.plannification.findFirst({ where: { id, deletedAt: null } });
    if (!regle) throw new NotFoundException('Récurrence introuvable');
    await this.verifierAcces(me, regle.promoteurId, true);

    const aujourdhui = new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate());
    await this.prisma.$transaction([
      this.prisma.plannification.update({ where: { id }, data: { deletedAt: new Date() } }),
      this.prisma.planning.updateMany({
        where: { plannificationId: id, fait: false, deletedAt: null, datePassage: { gte: aujourdhui } },
        data: { deletedAt: new Date() },
      }),
    ]);
    return { id, deleted: true };
  }
}
