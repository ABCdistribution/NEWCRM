import { Prisma } from '@crm/database';
import { PrismaService } from '../prisma/prisma.service';

/** Référence d'une périodicité de visite : nomenclature legacy 1..6, plus le code 7 « Tous les 2 mois » (ajouté en 2026). */
export type PeriodiciteRef = { code: number | null; libelle: string };

/** Intervalle en jours par code legacy, quand le libellé ne permet pas de le déduire. */
const JOURS_PAR_CODE: Record<number, number> = { 1: 4, 2: 7, 3: 14, 4: 21, 5: 30, 6: 45, 7: 60 };

/** Intervalle de visite en jours, déduit du libellé de la périodicité puis de son code ; null si inconnu. */
export function joursPeriodicite(periodicite?: PeriodiciteRef | null): number | null {
  if (!periodicite) return null;
  const l = periodicite.libelle
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[’`]/g, "'");
  if (l.includes('2 fois par semaine')) return 4;
  if (l.includes('fois par semaine')) return 7; // 1 fois / semaine
  if (l.includes('2 semaines')) return 14;
  if (l.includes('3 semaines')) return 21;
  if (/\b(2|deux) mois\b/.test(l) || l.includes('bimestriel')) return 60; // code 7
  if (l.includes("plus d'un mois")) return 45;
  if (l.includes('fois par mois') || l.includes('mensuel')) return 30;
  // Anciens libellés (compat)
  if (l.includes('hebdo')) return 7;
  if (l.includes('trimestriel')) return 90;
  if (l.includes('semestriel')) return 180;
  if (l.includes('annuel')) return 365;
  return periodicite.code === null ? null : (JOURS_PAR_CODE[periodicite.code] ?? null);
}

/**
 * Fenêtre « sans commande » en mois civils : le mois affiché pour une visite au moins mensuelle (ou sans périodicité),
 * sinon autant de mois que l'intervalle en couvre (« plus d'un mois » et « tous les 2 mois » : 2 ; trimestriel : 3…), 12 au plus.
 */
export function moisSansCommande(jours: number | null): number {
  if (jours === null || jours <= 31) return 1;
  return Math.min(12, Math.ceil(jours / 30));
}

/**
 * Filtre Prisma des magasins à relancer pour le mois affiché : sans commande (non annulée) sur une fenêtre adaptée à la
 * fréquence de visite de chaque magasin. Un magasin visité tous les deux mois n'est signalé qu'après deux mois sans
 * commande (demande de la direction régionale, 27/11/2026) ; sans périodicité, le mois seul compte.
 * Se combine par AND avec le périmètre de l'appelant, jamais à sa place.
 */
export async function filtreSansCommande(prisma: PrismaService, annee: number, mois: number): Promise<Prisma.ClientWhereInput> {
  const fin = new Date(annee, mois, 1);
  const refs = await prisma.periodicite.findMany({ select: { id: true, code: true, libelle: true } });

  // Périodicités regroupées par taille de fenêtre (en mois).
  const parFenetre = new Map<number, string[]>();
  for (const p of refs) {
    const n = moisSansCommande(joursPeriodicite(p));
    parFenetre.set(n, [...(parFenetre.get(n) ?? []), p.id]);
  }

  const sansCommandeSur = (n: number): Prisma.ClientWhereInput => ({
    commandes: { none: { dateAnnulation: null, dateCommande: { gte: new Date(annee, mois - n, 1), lt: fin } } },
  });
  const periodiciteParmi = (ids: string[]): Prisma.ClientWhereInput => ({
    periodicites: { some: { deletedAt: null, periodiciteId: { in: ids } } },
  });

  return {
    OR: [
      // Sans périodicité active, ou visite au moins mensuelle : sans commande sur le mois affiché.
      {
        AND: [
          { OR: [{ periodicites: { none: { deletedAt: null } } }, periodiciteParmi(parFenetre.get(1) ?? [])] },
          sansCommandeSur(1),
        ],
      },
      ...[...parFenetre.entries()]
        .filter(([n]) => n > 1)
        .map(([n, ids]) => ({ AND: [periodiciteParmi(ids), sansCommandeSur(n)] })),
    ],
  };
}
