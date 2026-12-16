import { PrismaService } from '../prisma/prisma.service';

/**
 * Année dont on lit les objectifs pour une période. Sur l'année civile en cours, si le CRM n'a encore aucun objectif
 * pour elle, on retient la première année suivante qui en a (les objectifs sont posés à l'avance : l'import peut
 * ne porter que sur l'année à venir). Pour une autre année (historique), on ne retient jamais une autre année :
 * comparer 2025 à l'objectif 2027 serait faux.
 */
export async function anneeObjectif(prisma: PrismaService, annee: number, aujourdhui: Date = new Date()): Promise<number> {
  if (annee !== aujourdhui.getFullYear()) return annee;
  const premier = await prisma.objectif.findFirst({
    where: { annee: { gte: annee } },
    orderBy: { annee: 'asc' },
    select: { annee: true },
  });
  return premier?.annee ?? annee;
}
