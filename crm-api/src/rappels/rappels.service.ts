import { Injectable, NotFoundException } from '@nestjs/common';
import { readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { Prisma, User } from '@crm/database';
import { PrismaService } from '../prisma/prisma.service';
import { auteursDeVisitesVisibles } from '../visites/visites.service';

/**
 * Bordereaux de retour des rappels produits (repris de l'ancien CRM), en lecture seule.
 * Périmètre identique aux visites, sur le promoteur du bordereau : promoteur = les siens ; CS / DR = leur équipe et
 * eux-mêmes ; siège (ADMIN, DIRECTION, ADV, MARKETING) = tout.
 */
@Injectable()
export class RappelsService {
  constructor(private readonly prisma: PrismaService) {}

  private perimetre(me: User): Prisma.BordereauRappelWhereInput {
    const auteurs = auteursDeVisitesVisibles(me);
    return auteurs ? { promoteur: auteurs } : {};
  }

  private readonly selection = {
    id: true,
    numero: true,
    dateRetour: true,
    codeMagasin: true,
    photoNom: true,
    promoteur: { select: { displayName: true } },
    client: { select: { enseigne: true } },
    _count: { select: { lignes: true } },
  } satisfies Prisma.BordereauRappelSelect;

  private entete(b: Prisma.BordereauRappelGetPayload<{ select: RappelsService['selection'] }>) {
    return {
      id: b.id,
      numero: b.numero,
      lignes: b._count.lignes,
      dateRetour: b.dateRetour,
      promoteur: b.promoteur?.displayName ?? '—',
      codeMagasin: b.codeMagasin,
      magasin: b.client?.enseigne ?? 'Magasin inconnu',
      photo: !!b.photoNom,
    };
  }

  async lister(me: User) {
    const rows = await this.prisma.bordereauRappel.findMany({
      where: this.perimetre(me),
      select: this.selection,
      orderBy: { dateRetour: 'desc' },
    });
    // « À retourner » (colonne de l'ancien CRM) : somme des quantités saisies sur les lignes.
    const sommes = await this.prisma.bordereauRappelLigne.groupBy({
      by: ['bordereauId'],
      where: { bordereau: this.perimetre(me) },
      _sum: { quantite: true },
    });
    const aRetourner = new Map(sommes.map((s) => [s.bordereauId, s._sum.quantite ?? 0]));
    return rows.map((b) => ({ ...this.entete(b), aRetourner: aRetourner.get(b.id) ?? 0 }));
  }

  private async trouver<S extends Prisma.BordereauRappelSelect>(me: User, id: string, select: S) {
    const b = await this.prisma.bordereauRappel.findFirst({ where: { AND: [{ id }, this.perimetre(me)] }, select });
    // Hors périmètre = introuvable : on ne révèle pas l'existence du bordereau.
    if (!b) throw new NotFoundException('Bordereau introuvable.');
    return b;
  }

  async detail(me: User, id: string) {
    const b = await this.trouver(me, id, {
      ...this.selection,
      lignes: {
        orderBy: { ordre: 'asc' },
        select: {
          numLot: true,
          ean: true,
          codeProduit: true,
          quantite: true,
          action: true,
          article: { select: { libelle: true, idIta: true } },
        },
      },
    });
    const { lignes, ...entete } = b as unknown as Prisma.BordereauRappelGetPayload<{ select: RappelsService['selection'] }> & {
      lignes: {
        numLot: string | null;
        ean: string | null;
        codeProduit: string;
        quantite: number;
        action: string | null;
        article: { libelle: string; idIta: string | null } | null;
      }[];
    };
    return {
      ...this.entete(entete),
      produits: lignes.map((l) => ({
        libelle: l.article?.libelle ?? '—',
        lot: l.numLot ?? '',
        ean: l.ean ?? '',
        codeProduit: l.codeProduit,
        codeLie: l.article?.idIta ?? '',
        quantite: l.quantite,
        action: l.action ?? '',
      })),
    };
  }

  async photo(me: User, id: string) {
    const b = await this.trouver(me, id, { photoNom: true });
    // basename : le nom vient de l'ancien CRM, il ne doit jamais sortir du dossier.
    const nom = b.photoNom ? basename(b.photoNom) : null;
    const dossier = join(process.env.IMPORT_DIR || '/imports', 'rappels');
    const donnees = nom && /\.jpe?g$/i.test(nom) ? await readFile(join(dossier, nom)).catch(() => null) : null;
    if (!donnees || !nom) throw new NotFoundException('Photo introuvable.');
    return { nom, donnees };
  }
}
