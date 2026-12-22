import Link from 'next/link';
import { getAdminAppareils } from '@/lib/api';
import {
  formaterDateComplete,
  formaterRelatif,
  hrefAppareils,
  tronquerMessage,
  validerQueryAppareils,
  type AppareilRow,
  type StatutAppareil,
} from '@/lib/appareils';
import { SearchBar } from '@/components/search-bar';
import { AdminJournalMobile } from '@/components/admin/journal-mobile';
import { hrefJournal } from '@/lib/journal-mobile';
import { Pagination } from '@/components/pagination';
import { ROLE_LABELS } from '@/components/badges';

const FOCUS = 'outline-none focus-visible:ring-2 focus-visible:ring-brand/40';

function Pastille({ ton, children }: { ton: 'alerte' | 'erreur'; children: React.ReactNode }) {
  const classes = ton === 'erreur' ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-700';
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${classes}`}>{children}</span>;
}

function Carte({
  libelle,
  valeur,
  statut,
  actif,
  recherche,
}: {
  libelle: string;
  valeur: number;
  statut?: StatutAppareil;
  actif: boolean;
  recherche?: string;
}) {
  return (
    <Link
      href={hrefAppareils({ statut, search: recherche })}
      aria-current={actif ? 'true' : undefined}
      className={`block rounded-xl border px-4 py-3 transition ${FOCUS} ${
        actif ? 'border-brand bg-brand/10' : 'border-neutral-100 bg-white shadow-card hover:bg-neutral-50'
      }`}
    >
      <p className="text-2xl font-bold tabular-nums text-neutral-900">{valeur}</p>
      <p className="mt-0.5 text-sm text-neutral-600">{libelle}</p>
    </Link>
  );
}

function Ligne({ a }: { a: AppareilRow }) {
  return (
    <tr className="align-top hover:bg-neutral-50">
      <td className="px-3 py-2.5">
        <p className="font-medium">{a.utilisateur.nom}</p>
        <p className="text-xs text-neutral-400">
          {ROLE_LABELS[a.utilisateur.role] ?? a.utilisateur.role}
          {a.utilisateur.secteur ? ` · ${a.utilisateur.secteur}` : ''}
        </p>
      </td>
      <td className="px-3 py-2.5">
        <p>{a.modele ?? '—'}</p>
        <p className="text-xs text-neutral-400">{a.systeme ?? '—'}</p>
      </td>
      <td className="px-3 py-2.5">
        <span className="font-mono text-xs">
          {a.versionApp}
          {a.buildApp !== null ? ` (${a.buildApp})` : ''}
        </span>
        {a.versionObsolete ? (
          <span className="ml-2">
            <Pastille ton="alerte">obsolète</Pastille>
          </span>
        ) : null}
      </td>
      <td className="px-3 py-2.5">
        <p>{formaterRelatif(a.dernierContactAt)}</p>
        <p className="text-xs text-neutral-400">{formaterDateComplete(a.dernierContactAt)}</p>
      </td>
      <td className="px-3 py-2.5 text-neutral-600">
        <p>{formaterRelatif(a.derniereSynchroAt)}</p>
        {a.derniereSynchroAt ? <p className="text-xs text-neutral-400">{formaterDateComplete(a.derniereSynchroAt)}</p> : null}
      </td>
      <td className="px-3 py-2.5 text-xs tabular-nums text-neutral-600">
        <p>{a.visitesEnAttente} visite{a.visitesEnAttente > 1 ? 's' : ''}</p>
        <p>{a.commandesEnAttente} commande{a.commandesEnAttente > 1 ? 's' : ''}</p>
      </td>
      <td className="px-3 py-2.5">
        <Link href={hrefJournal({ userId: a.utilisateur.id })} className={`text-xs text-brand underline ${FOCUS}`}>
          Voir le journal
        </Link>
        <div className="mt-1 flex flex-wrap gap-1">
          {a.enRetard ? <Pastille ton="alerte">en retard</Pastille> : null}
          {a.enErreur ? <Pastille ton="erreur">en erreur</Pastille> : null}
          {!a.enRetard && !a.enErreur ? <span className="text-xs text-neutral-400">—</span> : null}
        </div>
        {a.derniereErreur ? (
          <p className="mt-1 max-w-[16rem] break-words text-xs text-neutral-500" title={a.derniereErreur}>
            {tronquerMessage(a.derniereErreur)}
          </p>
        ) : null}
      </td>
    </tr>
  );
}

/** Supervision des téléphones : état remonté par l'application à chaque synchronisation. */
export async function AdminMobileOnglet({
  statut,
  search,
  page,
  vue,
  journal,
}: {
  statut?: string;
  search?: string;
  page?: string;
  vue?: string;
  /** Paramètres bruts de l'URL pour la vue Journal. */
  journal?: Record<string, string | undefined>;
}) {
  if (vue === 'journal') {
    return (
      <div className="flex flex-col gap-4">
        <BasculeVue actif="journal" />
        <AdminJournalMobile brut={{ ...journal, page }} />
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <BasculeVue actif="telephones" />
      <AdminTelephones statut={statut} search={search} page={page} />
    </div>
  );
}

function BasculeVue({ actif }: { actif: 'telephones' | 'journal' }) {
  const vues = [
    { id: 'telephones', libelle: 'Téléphones', href: '/admin?onglet=mobile' },
    { id: 'journal', libelle: 'Journal', href: hrefJournal() },
  ] as const;
  return (
    <nav aria-label="Vue de l'onglet Mobile" className="flex gap-2">
      {vues.map((v) => (
        <Link
          key={v.id}
          href={v.href}
          aria-current={v.id === actif ? 'page' : undefined}
          className={`rounded-lg border px-3 py-1.5 text-sm ${FOCUS} ${
            v.id === actif ? 'border-brand bg-brand/10 font-medium' : 'border-neutral-300 bg-white hover:bg-neutral-50'
          }`}
        >
          {v.libelle}
        </Link>
      ))}
    </nav>
  );
}

async function AdminTelephones({ statut, search, page }: { statut?: string; search?: string; page?: string }) {
  const query = validerQueryAppareils({ statut, search, page });
  const data = await getAdminAppareils(query);

  if (!data) {
    return (
      <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
        Impossible de charger les téléphones. L&apos;API est-elle démarrée ?
      </p>
    );
  }

  const ind = data.indicateurs;
  const cartes: { libelle: string; valeur: number; statut?: StatutAppareil }[] = [
    { libelle: 'Téléphones', valeur: ind.total },
    { libelle: 'Actifs', valeur: ind.actifs },
    { libelle: 'En retard', valeur: ind.enRetard, statut: 'enRetard' },
    { libelle: 'Version obsolète', valeur: ind.versionObsolete, statut: 'versionObsolete' },
    { libelle: 'En erreur', valeur: ind.enErreur, statut: 'enErreur' },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-neutral-500">
          En retard = sans contact depuis plus de {data.seuilRetardHeures} h.
          {data.versionReference ? ` Version de référence : ${data.versionReference}.` : ''}
        </p>
        <SearchBar placeholder="Nom, identifiant, modèle…" conserver={['onglet', 'statut']} />
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {cartes.map((c) => (
          <Carte key={c.libelle} {...c} actif={c.statut === query.statut} recherche={query.search} />
        ))}
      </div>

      {ind.total === 0 ? (
        <p className="rounded-xl border border-dashed border-neutral-300 bg-white px-4 py-8 text-center text-sm text-neutral-500">
          Aucun téléphone n&apos;a encore remonté son état : il apparaît après la première synchro de l&apos;application
          mise à jour.
        </p>
      ) : (
        <>
          <div className="overflow-x-auto rounded-xl bg-white shadow-card">
            <table className="w-full text-sm">
              <thead className="bg-neutral-50 text-left text-neutral-500">
                <tr>
                  <th className="px-3 py-2.5 font-medium">Promoteur</th>
                  <th className="px-3 py-2.5 font-medium">Téléphone</th>
                  <th className="px-3 py-2.5 font-medium">Version</th>
                  <th className="px-3 py-2.5 font-medium">Dernier contact</th>
                  <th className="px-3 py-2.5 font-medium">Dernière synchro</th>
                  <th className="px-3 py-2.5 font-medium">En attente</th>
                  <th className="px-3 py-2.5 font-medium">État / journal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {data.items.map((a) => (
                  <Ligne key={a.id} a={a} />
                ))}
                {data.items.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-neutral-400">
                      Aucun téléphone ne correspond à ce filtre.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
          <Pagination
            total={data.total}
            page={data.page}
            limit={data.limit}
            unite="téléphone"
            params={{ onglet: 'mobile', statut: query.statut, search: query.search }}
          />
        </>
      )}
    </div>
  );
}
