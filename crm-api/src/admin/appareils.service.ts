import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AppareilsQuery } from './dto/appareils.query';

export const SEUIL_RETARD_HEURES = 48;

/** Compare deux versions x.y.z segment par segment (numérique ; segment non numérique = 0). */
export function comparerVersions(a: string, b: string): number {
  const seg = (v: string) => v.trim().replace(/^v/i, '').split(/[.+-]/).map((s) => parseInt(s, 10) || 0);
  const x = seg(a);
  const y = seg(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return 0;
}

/** Supervision des téléphones (lecture seule). Volume faible (un enregistrement par installation) : calcul en mémoire. */
@Injectable()
export class AppareilsService {
  constructor(private readonly prisma: PrismaService) {}

  async lister(q: AppareilsQuery) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 25;
    const lignes = await this.prisma.appareilMobile.findMany({
      where: { user: { isActive: true } },
      include: { user: { select: { id: true, displayName: true, username: true, role: true, secteur: { select: { nom: true } } } } },
    });

    const minimale = process.env.APP_VERSION_MINIMALE?.trim() || null;
    let versionReference = minimale;
    if (!versionReference) {
      for (const l of lignes) {
        if (versionReference === null || comparerVersions(l.versionApp, versionReference) > 0) versionReference = l.versionApp;
      }
    }
    const limiteRetard = Date.now() - SEUIL_RETARD_HEURES * 3600_000;

    const tous = lignes.map((l) => ({
      id: l.id,
      utilisateur: {
        id: l.user.id,
        nom: l.user.displayName,
        role: l.user.role,
        secteur: l.user.secteur?.nom ?? null,
      },
      modele: l.modele,
      systeme: l.systeme,
      versionApp: l.versionApp,
      buildApp: l.buildApp,
      dernierContactAt: l.dernierContactAt,
      derniereSynchroAt: l.derniereSynchroAt,
      visitesEnAttente: l.visitesEnAttente,
      commandesEnAttente: l.commandesEnAttente,
      derniereErreur: l.derniereErreur,
      enRetard: l.dernierContactAt.getTime() < limiteRetard,
      versionObsolete: versionReference !== null && comparerVersions(l.versionApp, versionReference) < 0,
      enErreur: !!l.derniereErreur?.trim(),
      _recherche: `${l.user.displayName} ${l.user.username} ${l.modele ?? ''}`.toLowerCase(),
    }));

    const nb = (f: (a: (typeof tous)[number]) => boolean) => tous.filter(f).length;
    const enRetard = nb((a) => a.enRetard);
    const indicateurs = {
      total: tous.length,
      actifs: tous.length - enRetard,
      enRetard,
      versionObsolete: nb((a) => a.versionObsolete),
      enErreur: nb((a) => a.enErreur),
    };

    const terme = q.search?.trim().toLowerCase();
    const filtres = tous
      .filter((a) => (q.statut ? a[q.statut] : true))
      .filter((a) => (terme ? a._recherche.includes(terme) : true))
      .sort(
        (a, b) =>
          Number(b.enErreur) - Number(a.enErreur) ||
          Number(b.enRetard) - Number(a.enRetard) ||
          b.dernierContactAt.getTime() - a.dernierContactAt.getTime(),
      );

    const items = filtres.slice((page - 1) * limit, page * limit).map(({ _recherche, ...a }) => a);
    return { items, total: filtres.length, page, limit, indicateurs, seuilRetardHeures: SEUIL_RETARD_HEURES, versionReference };
  }
}
