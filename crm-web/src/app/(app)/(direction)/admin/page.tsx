import { ShieldCheck } from 'lucide-react';
import { getAdminApercu, getAdminOrganisation } from '@/lib/api';
import { requireRole } from '@/lib/roles';
import { AdminOnglets, ongletValide } from '@/components/admin/onglets';
import { AdminApercuOnglet } from '@/components/admin/apercu';
import { AdminUtilisateursOnglet } from '@/components/admin/utilisateurs';
import { AdminOrganisationOnglet } from '@/components/admin/organisation';
import { AdminSynchrosOnglet } from '@/components/admin/synchros';
import { AdminVisitesOnglet } from '@/components/admin/visites';
import { AdminContenusOnglet } from '@/components/admin/contenus';
import { AdminMobileOnglet } from '@/components/admin/mobile';
import { AdminApkOnglet } from '@/components/admin/apk';
import { AdminBientotOnglet } from '@/components/admin/bientot';

export const metadata = { title: 'Administration — Direction commerciale' };

const INDISPONIBLE = (
  <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
    Données indisponibles — l&apos;API est-elle démarrée ?
  </p>
);

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ onglet?: string; search?: string; page?: string; role?: string; secteur?: string; statut?: string; vue?: string; userId?: string; niveau?: string; type?: string; idAppareil?: string; depuis?: string; jusqua?: string; q?: string }>;
}) {
  // Réservé aux ADMIN (l'API le vérifie aussi sur chaque route).
  const acces = await requireRole(['ADMIN']);
  if (acces.refuse) return acces.refuse;

  const sp = await searchParams;
  const onglet = ongletValide(sp.onglet);

  let contenu: React.ReactNode;
  switch (onglet) {
    case 'apercu': {
      const data = await getAdminApercu();
      contenu = data ? <AdminApercuOnglet data={data} /> : INDISPONIBLE;
      break;
    }
    case 'utilisateurs':
      contenu = (
        <AdminUtilisateursOnglet
          search={sp.search ?? ''}
          page={Number(sp.page ?? '1') || 1}
          role={sp.role ?? ''}
          secteur={sp.secteur ?? ''}
          statut={sp.statut ?? ''}
        />
      );
      break;
    case 'organisation': {
      const data = await getAdminOrganisation();
      contenu = data ? <AdminOrganisationOnglet data={data} /> : INDISPONIBLE;
      break;
    }
    case 'synchros':
      contenu = await AdminSynchrosOnglet();
      break;
    case 'visites':
      contenu = await AdminVisitesOnglet();
      break;
    case 'mobile':
      contenu = await AdminMobileOnglet({
        statut: sp.statut, search: sp.search, page: sp.page,
        vue: sp.vue,
        journal: { userId: sp.userId, niveau: sp.niveau, type: sp.type, idAppareil: sp.idAppareil, depuis: sp.depuis, jusqua: sp.jusqua, q: sp.q },
      });
      break;
    case 'apk':
      contenu = await AdminApkOnglet();
      break;
    case 'contenus':
      contenu = <AdminContenusOnglet />;
      break;
    default:
      contenu = <AdminBientotOnglet onglet={onglet} />;
  }

  return (
    <div className="flex flex-col gap-5">
      <header className="flex items-center gap-4 rounded-2xl bg-navy-950 px-5 py-4 text-white shadow-card">
        <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand">
          <ShieldCheck size={24} aria-hidden />
        </span>
        <div className="min-w-0">
          <h1 className="text-xl font-bold leading-tight">Administration</h1>
          <p className="text-xs uppercase tracking-wider text-white/50">Console de gestion</p>
        </div>
        <span className="ml-auto rounded-md border border-white/20 px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-white/70">
          Accès administrateur
        </span>
      </header>
      <div className="flex flex-col gap-5">
        <AdminOnglets actif={onglet} />
        <div className="min-w-0">{contenu}</div>
      </div>
    </div>
  );
}
