import { Prisma } from '@crm/database';
import { PrismaService } from '../prisma/prisma.service';
import { codesRepresentantsDuPerimetre } from './perimetre-codes.util';
import { clientsDeLaRegion } from './region-minos.util';

type Appelant = { id: string; role: string; idRepr: string | null; regionId?: string | null };

/**
 * Clause de périmètre sur les clients à partir des codes représentants déjà calculés : `null` = pas de restriction.
 * Directeur régional : ses promoteurs OU les magasins rattachés à sa région par Minos (`secteur.regionId`) ;
 * DR sans région : périmètre vide. Les autres rôles : uniquement les codes représentants.
 */
export function clauseClientsDuPerimetre(
  user: { role: string; regionId?: string | null },
  codes: string[] | null,
): Prisma.ClientWhereInput | null {
  if (codes === null) return null;
  const parCodes: Prisma.ClientWhereInput[] =
    codes.length > 0 ? [{ idCommercial1: { in: codes } }, { idCommercial2: { in: codes } }] : [];
  if (user.role === 'DIRECTEUR_REGIONAL' && user.regionId) return { OR: [...parCodes, clientsDeLaRegion(user.regionId)] };
  if (parCodes.length === 0) return { id: { in: [] } };
  return { OR: parCodes };
}

/**
 * Filtre Prisma des magasins du périmètre de l'appelant — même règle que « Mes clients » (`GET /clients?mes=1`) :
 * le magasin doit avoir pour représentant (idCommercial1 ou idCommercial2) un code du périmètre
 * (promoteur : le sien ; chef de secteur : ses promoteurs ; directeur régional : ceux de sa région, plus les magasins
 * rattachés à sa région par Minos ; ADMIN / DIRECTION / ADV / MARKETING : tout).
 * Se combine par AND avec les autres conditions, jamais à leur place.
 */
export async function filtreClientsDuPerimetre(prisma: PrismaService, user: Appelant): Promise<Prisma.ClientWhereInput> {
  const codes = await codesRepresentantsDuPerimetre(prisma, { ...user, regionId: user.regionId ?? null });
  return clauseClientsDuPerimetre(user, codes) ?? {};
}
