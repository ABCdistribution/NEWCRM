import { ShoppingCart } from 'lucide-react';
import { BannierePage } from '@/components/banniere-page';
import Link from 'next/link';
import {
  getStatsCommandes,
  listCommandes,
  listCommandesApk,
  type CommandeApkRow,
  type CommandesResult,
  type Paginated,
  type StatutLivraison,
} from '@/lib/api';
import { ENCADREMENT, ROLES_COMMANDES_VISITES, requireRole } from '@/lib/roles';
import {
  libelleStatutApk,
  ONGLETS_COMMANDES,
  parseOngletCommandes,
  parseStatutApk,
  STATUTS_COMMANDE_APK,
  type OngletCommandes,
  type StatutCommandeApk,
} from '@/lib/commandes-onglets';
import { KpiTile } from '@/components/kpi-tile';
import { MesToggle } from '@/components/mes-toggle';
import { aUnPerimetre } from '@/lib/clients-liste';
import { LivraisonBadge, LIVRAISON } from '@/components/livraison-badge';
import { LivraisonLogistique } from '@/components/livraison-logistique';
import { ClassBadge } from '@/components/class-badge';
import { SearchBar } from '@/components/search-bar';
import { Pagination } from '@/components/pagination';

export const metadata = { title: 'Commandes' };

const EUR = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 2 });
const EUR0 = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const NB = new Intl.NumberFormat('fr-FR');

/** Filtres de livraison proposés : « En préparation » et « Livrée partielle » n'en sont pas (leurs pastilles restent affichées sur les commandes). */
const FILTRES_LIVRAISON: readonly StatutLivraison[] = ['EXPEDIEE', 'LIVREE'];
const DATE_FMT = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });

/** Paramètres d'URL conservés quand on lance une recherche. */
const PARAMS_CONSERVES = ['onglet', 'statut', 'annulees', 'livraison', 'stats', 'tous'];

const PILULE =
  'rounded-full border px-3 py-1 text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand dark:focus-visible:outline-accent';
const PILULE_ON = 'border-brand bg-brand text-white dark:border-accent dark:bg-accent dark:text-brand';
const PILULE_OFF =
  'border-neutral-200 text-neutral-600 hover:bg-neutral-100 dark:border-navy-700 dark:text-neutral-300 dark:hover:bg-navy-800';

function StatutBadge({ annulee }: { annulee: boolean }) {
  return annulee ? (
    <span className="rounded-full bg-red-500/10 px-2 py-0.5 text-xs font-medium text-red-600">Annulée</span>
  ) : (
    <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-600">Confirmée</span>
  );
}

/** Statut d'une commande saisie sur l'appli : En attente (ambre) ou Confirmée (vert). */
function StatutApkBadge({ statut }: { statut: StatutCommandeApk }) {
  return statut === 'EN_ATTENTE' ? (
    <span className="rounded-full bg-amber-500/10 px-2 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-400">
      {libelleStatutApk(statut)}
    </span>
  ) : (
    <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-600">
      {libelleStatutApk(statut)}
    </span>
  );
}

/** Lien de la ligne vers la commande ERP, quand la commande saisie sur l'appli y est intégrée. */
function LienErp({ c }: { c: CommandeApkRow }) {
  if (!c.commandeErp) return null;
  return (
    <Link
      href={`/commandes/${encodeURIComponent(c.commandeErp.id)}`}
      className="absolute inset-0 focus-visible:outline-2 focus-visible:outline-brand dark:focus-visible:outline-accent"
      aria-label={`Commande ${c.commandeErp.numero}`}
    />
  );
}

function ListeApk({ result }: { result: Paginated<CommandeApkRow> }) {
  return (
    <>
      {/* < md : cartes commandes. */}
      <ul className="flex flex-col gap-2.5 md:hidden">
        {result.data.map((c) => (
          <li key={c.id} className="relative rounded-2xl bg-white p-4 shadow-card">
            <LienErp c={c} />
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate font-mono text-xs font-medium text-brand dark:text-accent">{c.idCommandeApk}</p>
                <p className="mt-0.5 flex items-center gap-1.5 text-sm">
                  <span className="truncate">{c.client.enseigne}</span>
                  <ClassBadge value={c.client.niveauClass} size="xs" />
                </p>
                <p className="mt-0.5 truncate text-xs text-neutral-500">{c.promoteur.displayName}</p>
              </div>
              <StatutApkBadge statut={c.statut} />
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-neutral-500">
              <span className="font-medium text-neutral-800 dark:text-accent">{EUR.format(c.totalIndicatif)}</span>
              <span>{DATE_FMT.format(new Date(c.dateCommande))}</span>
              <span>{c.nbLignes} ligne{c.nbLignes > 1 ? 's' : ''}</span>
            </div>
            {c.statut === 'VALIDEE' && c.livraison ? (
              <div className="mt-2">
                <LivraisonLogistique livraison={c.livraison} />
              </div>
            ) : null}
          </li>
        ))}
        {result.data.length === 0 ? (
          <li className="rounded-2xl bg-white px-4 py-8 text-center text-sm text-neutral-400 shadow-card">
            Aucune commande trouvée.
          </li>
        ) : null}
      </ul>

      {/* ≥ md : tableau. */}
      <div className="hidden overflow-x-auto rounded-xl bg-white shadow-card md:block">
        <table className="w-full text-sm">
          <thead className="bg-neutral-50 text-left text-neutral-500 dark:bg-navy-950/50">
            <tr>
              <th className="px-4 py-2.5 font-medium">N°</th>
              <th className="px-4 py-2.5 font-medium">Date</th>
              <th className="px-4 py-2.5 font-medium">Client</th>
              <th className="px-4 py-2.5 font-medium">Promoteur</th>
              <th className="px-4 py-2.5 text-right font-medium">Lignes</th>
              <th className="px-4 py-2.5 text-right font-medium">Total indicatif</th>
              <th className="px-4 py-2.5 font-medium">Statut</th>
              <th className="px-4 py-2.5 font-medium">Livraison</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100 dark:divide-navy-700">
            {result.data.map((c) => (
              <tr key={c.id} className="relative hover:bg-neutral-50 dark:hover:bg-navy-800/50">
                <td
                  className="max-w-[10rem] truncate px-4 py-2.5 font-mono text-xs font-medium text-brand dark:text-accent"
                  title={c.idCommandeApk}
                >
                  <LienErp c={c} />
                  {c.idCommandeApk}
                </td>
                <td className="px-4 py-2.5 text-neutral-500">{DATE_FMT.format(new Date(c.dateCommande))}</td>
                <td className="px-4 py-2.5">
                  <span className="inline-flex items-center gap-1.5">
                    {c.client.enseigne}
                    <ClassBadge value={c.client.niveauClass} size="xs" />
                    <span className="font-mono text-xs text-neutral-400">{c.client.codeAs400}</span>
                  </span>
                </td>
                <td className="px-4 py-2.5">{c.promoteur.displayName}</td>
                <td className="px-4 py-2.5 text-right text-neutral-500">{c.nbLignes}</td>
                <td className="px-4 py-2.5 text-right font-medium dark:text-accent">{EUR.format(c.totalIndicatif)}</td>
                <td className="px-4 py-2.5">
                  <StatutApkBadge statut={c.statut} />
                </td>
                <td className="px-4 py-2.5">
                  <LivraisonLogistique livraison={c.statut === 'VALIDEE' ? c.livraison : null} />
                </td>
              </tr>
            ))}
            {result.data.length === 0 ? (
              <tr>
                <td colSpan={8}className="px-4 py-8 text-center text-neutral-400">
                  Aucune commande trouvée.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </>
  );
}

export default async function CommandesPage({
  searchParams,
}: {
  searchParams: Promise<{
    search?: string;
    page?: string;
    annulees?: string;
    livraison?: string;
    onglet?: string;
    statut?: string;
    stats?: string;
    tous?: string;
  }>;
}) {
  const acces = await requireRole(ROLES_COMMANDES_VISITES);
  if (acces.refuse) return acces.refuse;
  const sp = await searchParams;
  const search = sp.search ?? '';
  const page = Number(sp.page ?? '1') || 1;
  const annulees = sp.annulees === 'true';
  const livraison = FILTRES_LIVRAISON.includes(sp.livraison as StatutLivraison)
    ? (sp.livraison as StatutLivraison)
    : undefined;
  // Onglet porté par l'URL : promoteurs pour un COMMERCIAL, EDI pour les autres rôles par défaut.
  const onglet = parseOngletCommandes(sp.onglet, acces.me.role);
  const edi = onglet === 'edi';
  const statutApk = parseStatutApk(sp.statut);
  // Indicateurs : la journée par défaut, le mois sur demande (?stats=mois).
  const periodeStats: 'jour' | 'mois' = sp.stats === 'mois' ? 'mois' : 'jour';
  // « Mes commandes » (promoteur, chef de secteur, directeur régional) : coché par défaut ; décoché (?tous=1), toutes.
  const avecMes = edi && aUnPerimetre(acces.me.role);
  const mes = avecMes && sp.tous !== '1';

  /** URL de la page avec un ou plusieurs filtres modifiés ; ceux de l'onglet affiché sont conservés. */
  const lien = (modif: {
    onglet?: OngletCommandes;
    annulees?: boolean;
    livraison?: StatutLivraison | null;
    statut?: StatutCommandeApk | null;
    stats?: 'jour' | 'mois';
  }) => {
    const cible = modif.onglet ?? onglet;
    const q = new URLSearchParams();
    q.set('onglet', cible);
    if (modif.onglet && modif.onglet !== onglet) return `/commandes?${q}`;
    if (search) q.set('search', search);
    if (cible === 'edi') {
      if (modif.annulees ?? annulees) q.set('annulees', 'true');
      const liv = modif.livraison === undefined ? livraison : (modif.livraison ?? undefined);
      if (liv) q.set('livraison', liv);
      if ((modif.stats ?? periodeStats) === 'mois') q.set('stats', 'mois');
      if (avecMes && !mes) q.set('tous', '1');
    } else {
      const st = modif.statut === undefined ? statutApk : (modif.statut ?? undefined);
      if (st) q.set('statut', st);
    }
    return `/commandes?${q}`;
  };
  const avecLivraison = (statut?: StatutLivraison) => lien({ livraison: statut ?? null });
  const avecStatut = (statut?: StatutCommandeApk) => lien({ statut: statut ?? null });

  let result: CommandesResult | null = null;
  let resultApk: Paginated<CommandeApkRow> | null = null;
  let error: string | null = null;
  try {
    if (edi) {
      result = await listCommandes({ search, page, annulees, livraison, origine: 'edi', mes, tous: avecMes && !mes });
    } else {
      resultApk = await listCommandesApk({ search, page, statut: statutApk });
    }
  } catch {
    error = "Impossible de charger les commandes. L'API est-elle démarrée ?";
  }

  // Bandeau d'indicateurs (commandes ERP, onglet EDI) : encadrement uniquement (l'API réserve ces chiffres à ces rôles), du jour par défaut.
  const avecKpi = edi && ENCADREMENT.includes(acces.me.role);
  const k = avecKpi ? await getStatsCommandes(periodeStats) : null;
  const quand = periodeStats === 'jour' ? 'du jour' : 'du mois';
  const ceMoment = periodeStats === 'jour' ? "aujourd'hui" : 'ce mois';

  return (
    <div className="flex flex-col gap-4">
      <BannierePage titre={mes ? 'Mes commandes' : 'Commandes'} icone={ShoppingCart} />
      <div className="flex flex-wrap items-center justify-end gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {avecMes ? <MesToggle libelle="Mes commandes" /> : null}
          {/* Filtre annulées */}
          {edi ? (
            <Link
              href={lien({ annulees: !annulees })}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand dark:focus-visible:outline-accent ${
                annulees
                  ? 'border-red-300 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-400'
                  : 'border-neutral-200 text-neutral-500 hover:border-neutral-300 dark:border-navy-700'
              }`}
            >
              {annulees ? '✕ Annulées uniquement' : 'Annulées'}
            </Link>
          ) : null}
          <SearchBar
            placeholder={edi ? 'N° commande, client, code…' : 'N°, client, promoteur…'}
            conserver={PARAMS_CONSERVES}
          />
        </div>
      </div>

      <nav aria-label="Type de commandes" className="flex flex-wrap gap-1 rounded-2xl bg-white p-2 shadow-card">
        {ONGLETS_COMMANDES.map((o) => {
          const courant = o.id === onglet;
          return (
            <Link
              key={o.id}
              href={lien({ onglet: o.id })}
              aria-current={courant ? 'page' : undefined}
              className={`rounded-lg border-b-[3px] px-3 py-2 text-sm font-medium whitespace-nowrap transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand dark:focus-visible:outline-accent ${
                courant
                  ? 'border-brand bg-brand/10 text-navy'
                  : 'border-transparent text-neutral-600 hover:bg-neutral-50 hover:text-neutral-900'
              }`}
            >
              {o.label}
            </Link>
          );
        })}
      </nav>

      {avecKpi ? (
        <section aria-label={`Indicateurs ${quand}`} className="flex flex-col gap-3">
          {/* Période des indicateurs : la journée à l'ouverture, le mois sur demande (?stats=mois) */}
          <nav aria-label="Période des indicateurs" className="flex items-center gap-1 self-start rounded-xl bg-white p-1 shadow-card">
            {(['jour', 'mois'] as const).map((p) => (
              <Link
                key={p}
                href={lien({ stats: p })}
                aria-current={periodeStats === p ? 'true' : undefined}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand dark:focus-visible:outline-accent ${
                  periodeStats === p ? 'bg-brand text-white' : 'text-neutral-500 hover:bg-neutral-100 dark:hover:bg-navy-800'
                }`}
              >
                {p === 'jour' ? "Aujourd'hui" : 'Ce mois'}
              </Link>
            ))}
          </nav>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <KpiTile
              label={`CA ${quand}`}
              info={`Chiffre d'affaires des commandes ${quand}`}
              value={k ? EUR0.format(k.ca) : '—'}
              sub={periodeStats === 'jour' ? 'vs même jour N-1' : 'vs N-1'}
              pill={
                k?.deltaPct == null
                  ? undefined
                  : { text: `${k.deltaPct >= 0 ? '↑' : '↓'} ${Math.abs(k.deltaPct)}%`, tone: k.deltaPct >= 0 ? 'up' : 'down' }
              }
            />
            <KpiTile
              label={`Commandes ${quand}`}
              info={`Nombre de commandes ${ceMoment}`}
              value={k ? NB.format(k.commandes) : '—'}
              sub={ceMoment}
            />
            <KpiTile
              label="Panier moyen"
              info={`Montant moyen par commande ${ceMoment}`}
              value={k ? EUR0.format(k.panierMoyen) : '—'}
              sub={ceMoment}
            />
            <KpiTile
              label="Clients commandants"
              info={`Clients ayant passé commande ${ceMoment}`}
              value={k ? NB.format(k.clientsCommandants) : '—'}
              sub={k ? `sur ${NB.format(k.clientsTotal)} clients` : undefined}
            />
          </div>
        </section>
      ) : null}

      {edi ? (
        /* Filtre par statut de livraison (côté API : GET /commandes?livraison=). */
        <nav aria-label="Filtrer par livraison" className="flex flex-wrap items-center gap-1.5 rounded-2xl bg-white p-3 shadow-card">
          <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-neutral-400">Livraison</span>
          <Link
            href={avecLivraison()}
            aria-current={livraison === undefined ? 'true' : undefined}
            className={`${PILULE} ${livraison === undefined ? PILULE_ON : PILULE_OFF}`}
          >
            Toutes
          </Link>
          {FILTRES_LIVRAISON.map((statut) => (
            <Link
              key={statut}
              href={avecLivraison(statut)}
              aria-current={livraison === statut ? 'true' : undefined}
              className={`${PILULE} ${livraison === statut ? PILULE_ON : PILULE_OFF}`}
            >
              {LIVRAISON[statut].label}
            </Link>
          ))}
        </nav>
      ) : (
        /* Filtre par statut (côté API : GET /commandes/apk?statut=). */
        <nav aria-label="Filtrer par statut" className="flex flex-wrap items-center gap-1.5 rounded-2xl bg-white p-3 shadow-card">
          <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-neutral-400">Statut</span>
          <Link
            href={avecStatut()}
            aria-current={statutApk === undefined ? 'true' : undefined}
            className={`${PILULE} ${statutApk === undefined ? PILULE_ON : PILULE_OFF}`}
          >
            Toutes
          </Link>
          {STATUTS_COMMANDE_APK.map((s) => (
            <Link
              key={s.id}
              href={avecStatut(s.id)}
              aria-current={statutApk === s.id ? 'true' : undefined}
              className={`${PILULE} ${statutApk === s.id ? PILULE_ON : PILULE_OFF}`}
            >
              {s.label}
            </Link>
          ))}
        </nav>
      )}

      {error ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">
          {error}
        </p>
      ) : resultApk ? (
        <>
          <ListeApk result={resultApk} />
          <Pagination
            total={resultApk.total}
            page={resultApk.page}
            limit={resultApk.limit}
            params={{ onglet, search, ...(statutApk ? { statut: statutApk } : {}) }}
          />
        </>
      ) : (
        <>
          {/* < md : cartes commandes. */}
          <ul className="flex flex-col gap-2.5 md:hidden">
            {result!.data.map((c) => (
              <li key={c.id} className="relative rounded-2xl bg-white p-4 shadow-card">
                <Link href={`/commandes/${c.id}`} className="absolute inset-0 focus-visible:outline-2 focus-visible:outline-brand dark:focus-visible:outline-accent" aria-label={`Commande ${c.numero}`} />
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono text-xs font-medium text-brand dark:text-accent">{c.numero}</p>
                    <p className="mt-0.5 flex items-center gap-1.5 text-sm">
                      <span className="truncate">{c.client ? c.client.enseigne : (c.raisonSocialeCmd ?? '—')}</span>
                      <ClassBadge value={c.client?.niveauClass} size="xs" />
                    </p>
                  </div>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    <StatutBadge annulee={c.annulee} />
                    {c.livraison && !c.annulee ? (
                      <LivraisonLogistique livraison={c.livraison} />
                    ) : (
                      <LivraisonBadge statut={c.statutLivraison} annulee={c.annulee} />
                    )}
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-neutral-500">
                  <span className="font-medium text-neutral-800 dark:text-accent">{EUR.format(c.total)}</span>
                  <span>{c.dateCommande ? DATE_FMT.format(new Date(c.dateCommande)) : '—'}</span>
                  <span>{c.nbLignes} ligne{c.nbLignes > 1 ? 's' : ''}</span>
                  {c.typeCmd ? (
                    <span className="rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-xs dark:bg-navy-800">{c.typeCmd}</span>
                  ) : null}
                </div>
              </li>
            ))}
            {result!.data.length === 0 ? (
              <li className="rounded-2xl bg-white px-4 py-8 text-center text-sm text-neutral-400 shadow-card">
                Aucune commande trouvée.
              </li>
            ) : null}
          </ul>

          {/* ≥ md : tableau. */}
          <div className="hidden overflow-x-auto rounded-xl bg-white shadow-card md:block">
            <table className="w-full text-sm">
              <thead className="bg-neutral-50 text-left text-neutral-500 dark:bg-navy-950/50">
                <tr>
                  <th className="px-4 py-2.5 font-medium">N°</th>
                  <th className="px-4 py-2.5 font-medium">Date</th>
                  <th className="px-4 py-2.5 font-medium">Client</th>
                  <th className="px-4 py-2.5 font-medium">Type</th>
                  <th className="px-4 py-2.5 text-right font-medium">Lignes</th>
                  <th className="px-4 py-2.5 text-right font-medium">Total</th>
                  <th className="px-4 py-2.5 font-medium">Statut</th>
                  <th className="px-4 py-2.5 font-medium">Livraison</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-navy-700">
                {result!.data.map((c) => (
                  <tr key={c.id} className="relative hover:bg-neutral-50 dark:hover:bg-navy-800/50">
                    <td className="px-4 py-2.5 font-mono text-xs font-medium text-brand dark:text-accent">
                      <Link href={`/commandes/${c.id}`} className="absolute inset-0 focus-visible:outline-2 focus-visible:outline-brand dark:focus-visible:outline-accent" aria-label={`Commande ${c.numero}`} />
                      {c.numero}
                    </td>
                    <td className="px-4 py-2.5 text-neutral-500">
                      {c.dateCommande ? DATE_FMT.format(new Date(c.dateCommande)) : '—'}
                    </td>
                    <td className="px-4 py-2.5">
                      {c.client ? (
                        <span className="inline-flex items-center gap-1.5">
                          {c.client.enseigne}
                          <ClassBadge value={c.client.niveauClass} size="xs" />
                          <span className="font-mono text-xs text-neutral-400">{c.client.codeAs400}</span>
                        </span>
                      ) : (
                        <span className="text-neutral-400">{c.raisonSocialeCmd ?? '—'}</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      {c.typeCmd ? (
                        <span className="rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-xs text-neutral-500 dark:bg-navy-800">
                          {c.typeCmd}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right text-neutral-500">{c.nbLignes}</td>
                    <td className="px-4 py-2.5 text-right font-medium dark:text-accent">{EUR.format(c.total)}</td>
                    <td className="px-4 py-2.5">
                      <StatutBadge annulee={c.annulee} />
                    </td>
                    <td className="px-4 py-2.5">
                      {c.livraison && !c.annulee ? (
                        <LivraisonLogistique livraison={c.livraison} />
                      ) : (
                        <LivraisonBadge statut={c.statutLivraison} annulee={c.annulee} />
                      )}
                    </td>
                  </tr>
                ))}
                {result!.data.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-neutral-400">
                      Aucune commande trouvée.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
          <Pagination
            total={result!.total}
            page={result!.page}
            limit={result!.limit}
            params={{ onglet, search, ...(annulees ? { annulees: 'true' } : {}), ...(livraison ? { livraison } : {}), ...(periodeStats === 'mois' ? { stats: 'mois' } : {}), ...(avecMes && !mes ? { tous: '1' } : {}) }}
          />
        </>
      )}
    </div>
  );
}
