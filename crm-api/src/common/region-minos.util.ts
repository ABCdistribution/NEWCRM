import { Prisma } from '@crm/database';
import { REGIONS_FR } from './regions.util';

/**
 * Rattachement des magasins à une région via le fichier clients Minos (`CLI_*.txt`, champ `code_region`, colonnes 391-395).
 *
 * Table de correspondance code Minos -> code de secteur/région AD (vérifiée sur le fichier du 2026-12-16 en croisant
 * codes postaux et région AD du promoteur). À MODIFIER ICI uniquement si Minos change ses codes.
 * Tout code absent de cette table (999, 902, *****, 1000, 087, 003, vide…) n'est PAS rattaché : `secteurId` reste tel quel.
 */
export const CODE_REGION_MINOS_VERS_SECTEUR: Readonly<Record<string, string>> = {
  '001': 'IDF', // Île-de-France (75, 77, 78, 91-95)
  '002': 'NE', // Nord-Est
  '004': 'NO', // Nord-Ouest
  '007': 'SO', // Sud-Ouest
  '008': 'SE', // Sud-Est
  '098': 'BENELUX', // Benelux
  '009': 'COR', // Corse
};

/** Code de secteur AD pour un `code_region` Minos brut (espaces tolérés), ou null si inconnu / ambigu. */
export function secteurCodeDepuisRegionMinos(brut: string | null | undefined): string | null {
  const code = (brut ?? '').trim();
  return Object.prototype.hasOwnProperty.call(CODE_REGION_MINOS_VERS_SECTEUR, code)
    ? CODE_REGION_MINOS_VERS_SECTEUR[code]
    : null;
}

/** Client minimal du moteur Prisma nécessaire (PrismaService ou PrismaClient). */
interface PrismaSecteurs {
  region: { findMany(args: any): Promise<{ id: string; code: string }[]> };
  secteur: {
    upsert(args: any): Promise<{ id: string; code: string }>;
  };
}

/** Nom d'un secteur AD d'après son code (régions de `REGIONS_FR`). */
function nomSecteur(code: string): string {
  return Object.values(REGIONS_FR).find((r) => r.code === code)?.nom ?? code;
}

/**
 * Garantit l'existence des secteurs AD cibles (upsert par code, idempotent ; `regionId` = région de même code si elle
 * existe, jamais écrasé s'il est déjà posé). Retourne code de secteur -> id.
 */
export async function assurerSecteursRegionMinos(prisma: PrismaSecteurs): Promise<Map<string, string>> {
  const codes = [...new Set(Object.values(CODE_REGION_MINOS_VERS_SECTEUR))];
  const regions = new Map((await prisma.region.findMany({ where: { code: { in: codes } }, select: { id: true, code: true } })).map((r) => [r.code, r.id]));
  const out = new Map<string, string>();
  for (const code of codes) {
    const regionId = regions.get(code);
    const s = await prisma.secteur.upsert({
      where: { code },
      create: { code, nom: nomSecteur(code), ...(regionId ? { regionId } : {}) },
      update: {},
      select: { id: true, code: true },
    });
    out.set(code, s.id);
    // Secteur existant sans région : on le rattache à la région de même code (sans toucher à un regionId déjà posé).
  }
  return out;
}

/** Filtre Prisma : clients dont le secteur appartient à la région donnée. */
export function clientsDeLaRegion(regionId: string): Prisma.ClientWhereInput {
  return { secteur: { is: { regionId } } };
}

/**
 * Filtre Prisma des commandes ERP d'un directeur régional : commandes d'un promoteur de sa région (codes
 * représentants) OU commandes d'un magasin rattaché à sa région par Minos. Jamais utilisé pour un autre rôle.
 */
export function commandesDuDirecteurRegional(codes: string[], regionId: string): Prisma.CommandeWhereInput {
  return {
    OR: [...(codes.length > 0 ? [{ idRepr: { in: codes } }] : []), { client: { is: clientsDeLaRegion(regionId) } }],
  };
}

/** Idem pour les commandes mobiles : promoteur de la région OU magasin rattaché à la région. */
export function commandesApkDuDirecteurRegional(codes: string[], regionId: string): Prisma.CommandeApkWhereInput {
  return {
    OR: [
      ...(codes.length > 0 ? [{ promoteur: { idRepr: { in: codes } } }] : []),
      { client: { is: clientsDeLaRegion(regionId) } },
    ],
  };
}
