import { ShoppingCart } from 'lucide-react';
import { BannierePage } from '@/components/banniere-page';
import Link from 'next/link';
import {
  CommandesToutesError,
  getStatsCommandes,
  listCommandesToutes,
  type CommandesToutesResult,
  type CommandeToutesRow,
  type StatutLivraison,
} from '@/lib/api';
import { ENCADREMENT, ROLES_COMMANDES_VISITES, requireRole } from '@/lib/roles';
import {
  libelleStatutApk,
  lienDetailCommande,
  parseSource,
  parseStatutApk,
  SOURCES_COMMANDE,
  STATUTS_COMMANDE_APK,
  type SourceCommande,
  type StatutCommandeApk,
} from '@/lib/commandes-filtres';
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
const PARAMS_CONSERVES = ['source', 'statut', 'annulees', 'livraison', 'stats', 'tous'];

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand dark:focus-visible:outline-accent';
const PILULE = `rounded-full border px-3 py-1 text-xs font-medium transition ${FOCUS}`;
const PILULE_ON = 'border-brand bg-brand text-white dark:border-accent dark:bg-accent dark:text-brand';
const PILULE_OFF =
  'border-neutral-200 text-neutral-600 hover:bg-neutral-100 dark:border-navy-700 dark:text-neutral-300 dark:hover:bg-navy-800';
const PILULE_INACTIVE = 'cursor-not-allowed border-neutral-200 text-neutral-400 opacity-50 dark:border-navy-700';

/** Pastille de la source : CRM (saisie sur l'appli) ou EDI (ERP). */
function SourceBadge({ origine }: { origine: 'CRM' | 'EDI' }) {
  return origine === 'CRM' ? (
    <span
      title="Commande saisie sur l'application mobile"
      className="rounded-full bg-brand/10 px-2 py-0.5 text-xs font-semibold text-brand dark:bg-accent/10 dark:text-accent"
    >
      CRM
    </span>
  ) : (
    <span
      title="Commande reçue par EDI (ERP)"
      className="rounded-full bg-neutral-100 px-2 py-0.5 text-xs font-semibold text-neutral-600 dark:bg-navy-800 dark:text-neutral-300"
    >
      EDI
    </span>
  );
}

function StatutBadge({ l }: { l: CommandeToutesRow }) {
  if (l.origine === 'EDI') {
    return l.statut === 'ANNULEE' ? (
      <span className="rounded-full bg-red-500/10 px-2 py-0.5 text-xs font-medium text-red-600">Annulée</span>
    ) : (
      <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-600">Confirmée</span>
    );
  }
  return l.statut === 'EN_ATTENTE' ? (
    <span className="rounded-full bg-amber-500/10 px-2 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-400">
      {libelleStatutApk('EN_ATTENTE')}
    </span>
  ) : (
    <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-600">
      {libelleStatutApk('VALIDEE')}
    </span>
  );
}

/** Livraison : suivi logistique si connu, sinon statut ERP (EDI) ; rien pour une commande CRM pas encore intégrée. */
function LivraisonCell({ l }: { l: CommandeToutesRow }) {
  if (l.origine === 'EDI') {
    const annulee = l.statut === 'ANNULEE';
    if (l.livraison && !annulee) return <LivraisonLogistique livraison={l.livraison} />;
    return <LivraisonBadge statut={l.statut as StatutLivraison} annulee={annulee} />;
  }
  return <LivraisonLogistique livraison={l.statut === 'VALIDEE' ? l.livraison : null} />;
}

/** Lien couvrant toute la ligne : chaque commande ouvre un détail (ERP ou saisie appli). */
function LienLigne({ l }: { l: CommandeToutesRow }) {
  return (
    <Link
      href={lienDetailCommande(l)}
      className={`absolute inset-0 ${FOCUS}`}
      aria-label={`Commande ${l.numero}, ${l.origine === 'CRM' ? 'saisie CRM' : 'EDI'}`}
    />
  );
}

function dateTxt(d: string | null) {
  return d ? DATE_FMT.format(new Date(d)) : '—';
}

function ClientTxt({ l }: { l: CommandeToutesRow }) {
  if (!l.client) return <span className="text-neutral-400">—</span>;
  return (
    <span className="inline-flex items-center gap-1.5">
      {l.client.enseigne}
      <ClassBadge value={l.client.niveauClass} size="xs" />
      <span className="font-mono text-xs text-neutral-400">{l.client.codeAs400}</span>
    </span>
  );
}

function ListeToutes({ result }: { result: CommandesToutesResult }) {
  return (
    <>
      {/* < md : cartes commandes. */}
      <ul className="flex flex-col gap-2.5 md:hidden">
        {result.data.map((l) => (
          <li key={l.cle} className="relative rounded-2xl bg-white p-4 shadow-card">
            <LienLigne l={l} />
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="flex items-center gap-2">
                  <SourceBadge origine={l.origine} />
                  <span className="truncate font-mono text-xs font-medium text-brand dark:text-accent">{l.numero}</span>
                </p>
                <p className="mt-0.5 flex items-center gap-1.5 text-sm">
                  <span className="truncate">{l.client ? l.client.enseigne : '—'}</span>
                  <ClassBadge value={l.client?.niveauClass} size="xs" />
                </p>
                {l.promoteur ? <p className="mt-0.5 truncate text-xs text-neutral-500">{l.promoteur.displayName}</p> : null}
              </div>
              <span className="flex shrink-0 flex-col items-end gap-1">
                <StatutBadge l={l} />
                <LivraisonCell l={l} />
              </span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-neutral-500">
              <span className="font-medium text-neutral-800 dark:text-accent">{EUR.format(l.total)}</span>
              <span>{dateTxt(l.date)}</span>
              <span>{l.nbLignes} ligne{l.nbLignes > 1 ? 's' : ''}</span>
            </div>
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
          <caption className="sr-only">Commandes CRM et EDI</caption>
          <thead className="bg-neutral-50 text-left text-neutral-500 dark:bg-navy-950/50">
            <tr>
              <th scope="col" className="px-4 py-2.5 font-medium">N°</th>
              <th scope="col" className="px-4 py-2.5 font-medium">Source</th>
              <th scope="col" className="px-4 py-2.5 font-medium">Date</th>
              <th scope="col" className="px-4 py-2.5 font-medium">Client</th>
              <th scope="col" className="px-4 py-2.5 font-medium">Promoteur</th>
              <th scope="col" className="px-4 py-2.5 text-right font-medium">Lignes</th>
              <th scope="col" className="px-4 py-2.5 text-right font-medium">Total</th>
              <th scope="col" className="px-4 py-2.5 font-medium">Statut</th>
              <th scope="col" className="px-4 py-2.5 font-medium">Livraison</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100 dark:divide-navy-700">
            {result.data.map((l) => (
              <tr key={l.cle} className="relative hover:bg-neutral-50 dark:hover:bg-navy-800/50">
                <td
                  className="max-w-[10rem] truncate px-4 py-2.5 font-mono text-xs font-medium text-brand dark:text-accent"
                  title={l.numero}
                >
                  <LienLigne l={l} />
                  {l.numero}
                </td>
                <td className="px-4 py-2.5"><SourceBadge origine={l.origine} /></td>
                <td className="px-4 py-2.5 text-neutral-500">{dateTxt(l.date)}</td>
                <td className="px-4 py-2.5"><ClientTxt l={l} /></td>
                <td className="px-4 py-2.5">{l.promoteur?.displayName ?? <span className="text-neutral-400">—</span>}</td>
                <td className="px-4 py-2.5 text-right text-neutral-500">{l.nbLignes}</td>
                <td className="px-4 py-2.5 text-right font-medium dark:text-accent">{EUR.format(l.total)}</td>
                <td className="px-4 py-2.5"><StatutBadge l={l} /></td>
                <td className="px-4 py-2.5"><LivraisonCell l={l} /></td>
              </tr>
            ))}
            {result.data.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center text-neutral-400">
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
    source?: string;
    annulees?: string;
    livraison?: string;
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
  const source = parseSource(sp.source);
  const statutApk = parseStatutApk(sp.statut);
  // Indicateurs : la journée par défaut, le mois sur demande (?stats=mois).
  const periodeStats: 'jour' | 'mois' = sp.stats === 'mois' ? 'mois' : 'jour';
  // « Mes commandes » (promoteur, chef de secteur, directeur régional) : coché par défaut ; décoché (?tous=1), toutes.
  const avecMes = aUnPerimetre(acces.me.role);
  const mes = avecMes && sp.tous !== '1';
  // Filtres propres à une source : annulées / livraison = EDI (écartent le CRM), statut = CRM.
  const filtreEdi = annulees || livraison !== undefined;

  /** URL de la page avec un ou plusieurs filtres modifiés ; les autres sont conservés (retour à la page 1). */
  const lien = (modif: {
    source?: SourceCommande | null;
    annulees?: boolean;
    livraison?: StatutLivraison | null;
    statut?: StatutCommandeApk | null;
    stats?: 'jour' | 'mois';
  }) => {
    const src = modif.source === undefined ? source : (modif.source ?? undefined);
    const q = new URLSearchParams();
    if (src) q.set('source', src);
    if (search) q.set('search', search);
    const st = modif.statut === undefined ? statutApk : (modif.statut ?? undefined);
    if (st && src !== 'EDI') q.set('statut', st);
    if ((modif.annulees ?? annulees) && src !== 'CRM') q.set('annulees', 'true');
    const liv = modif.livraison === undefined ? livraison : (modif.livraison ?? undefined);
    if (liv && src !== 'CRM') q.set('livraison', liv);
    if ((modif.stats ?? periodeStats) === 'mois') q.set('stats', 'mois');
    if (avecMes && !mes) q.set('tous', '1');
    const s = q.toString();
    return s ? `/commandes?${s}` : '/commandes';
  };

  let result: CommandesToutesResult | null = null;
  let error: string | null = null;
  try {
    result = await listCommandesToutes({
      search,
      page,
      origine: source,
      // Le statut CRM écarte la source EDI côté API : on ne l'envoie pas quand la source EDI est demandée.
      statut: source === 'EDI' ? undefined : statutApk,
      annulees,
      livraison,
      mes,
      tous: avecMes && !mes,
    });
  } catch (e) {
    // 400 (ex. au-delà de 5 000 résultats) : message français de l'API ; sinon texte générique.
    error =
      e instanceof CommandesToutesError && e.status === 400
        ? e.message
        : "Impossible de charger les commandes. L'API est-elle démarrée ?";
  }

  // Bandeau d'indicateurs (commandes ERP) : encadrement uniquement (l'API réserve ces chiffres à ces rôles), du jour par défaut.
  const avecKpi = ENCADREMENT.includes(acces.me.role);
  const k = avecKpi ? await getStatsCommandes(periodeStats) : null;
  const quand = periodeStats === 'jour' ? 'du jour' : 'du mois';
  const ceMoment = periodeStats === 'jour' ? "aujourd'hui" : 'ce mois';

  const pilule = (actif: boolean) => `${PILULE} ${actif ? PILULE_ON : PILULE_OFF}`;
  const statutInactif = source === 'EDI';
  const livraisonInactive = source === 'CRM';

  return (
    <div className="flex flex-col gap-4">
      <BannierePage titre={mes ? 'Mes commandes' : 'Commandes'} icone={ShoppingCart} />
      <div className="flex flex-wrap items-center justify-end gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {avecMes ? <MesToggle libelle="Mes commandes" /> : null}
          <SearchBar placeholder="N°, client, promoteur…" conserver={PARAMS_CONSERVES} />
        </div>
      </div>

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

      <section aria-label="Filtres" className="flex flex-col gap-2.5 rounded-2xl bg-white p-3 shadow-card">
        <nav aria-label="Filtrer par source" className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-neutral-400">Source</span>
          <Link href={lien({ source: null })} aria-current={source === undefined ? 'true' : undefined} className={pilule(source === undefined)}>
            Toutes
          </Link>
          {SOURCES_COMMANDE.map((s) => (
            <Link key={s.id} href={lien({ source: s.id })} aria-current={source === s.id ? 'true' : undefined} className={pilule(source === s.id)}>
              {s.label}
            </Link>
          ))}
        </nav>

        <nav aria-label="Filtrer par statut CRM" className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-neutral-400">Statut CRM</span>
          {statutInactif ? (
            <>
              {[{ id: undefined, label: 'Toutes' }, ...STATUTS_COMMANDE_APK].map((s) => (
                <span key={s.id ?? 'toutes'} aria-disabled="true" className={`${PILULE} ${PILULE_INACTIVE}`}>
                  {s.label}
                </span>
              ))}
            </>
          ) : (
            <>
              <Link href={lien({ statut: null })} aria-current={statutApk === undefined ? 'true' : undefined} className={pilule(statutApk === undefined)}>
                Toutes
              </Link>
              {STATUTS_COMMANDE_APK.map((s) => (
                <Link key={s.id} href={lien({ statut: s.id })} aria-current={statutApk === s.id ? 'true' : undefined} className={pilule(statutApk === s.id)}>
                  {s.label}
                </Link>
              ))}
            </>
          )}
        </nav>

        <nav aria-label="Filtrer par livraison EDI" className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-neutral-400">Livraison EDI</span>
          {livraisonInactive ? (
            <>
              {['Toutes', ...FILTRES_LIVRAISON.map((s) => LIVRAISON[s].label), 'Annulées'].map((label) => (
                <span key={label} aria-disabled="true" className={`${PILULE} ${PILULE_INACTIVE}`}>
                  {label}
                </span>
              ))}
            </>
          ) : (
            <>
              <Link href={lien({ livraison: null })} aria-current={livraison === undefined ? 'true' : undefined} className={pilule(livraison === undefined)}>
                Toutes
              </Link>
              {FILTRES_LIVRAISON.map((s) => (
                <Link key={s} href={lien({ livraison: s })} aria-current={livraison === s ? 'true' : undefined} className={pilule(livraison === s)}>
                  {LIVRAISON[s].label}
                </Link>
              ))}
              <Link
                href={lien({ annulees: !annulees })}
                aria-current={annulees ? 'true' : undefined}
                className={`${PILULE} ${
                  annulees
                    ? 'border-red-300 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-400'
                    : PILULE_OFF
                }`}
              >
                {annulees ? '✕ Annulées uniquement' : 'Annulées'}
              </Link>
            </>
          )}
        </nav>

        <p className="text-xs text-neutral-500">
          Le statut CRM ne concerne que les commandes saisies sur l&apos;appli ; la livraison et les annulées ne concernent que
          les commandes EDI.
          {source === 'EDI' ? ' Source EDI : le filtre de statut CRM est désactivé.' : ''}
          {source === 'CRM' ? ' Source CRM : les filtres de livraison et d\'annulation sont désactivés.' : ''}
          {source === undefined && statutApk && !filtreEdi ? ' Statut CRM sélectionné : seules les commandes CRM sont listées.' : ''}
          {source === undefined && filtreEdi ? ' Livraison ou annulées sélectionnées : seules les commandes EDI sont listées.' : ''}
        </p>
      </section>

      {error ? (
        <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">
          {error}
        </p>
      ) : (
        <>
          <p className="text-xs text-neutral-500" aria-live="polite">
            {NB.format(result!.total)} commande{result!.total > 1 ? 's' : ''} · {NB.format(result!.totalCrm)} CRM · {NB.format(result!.totalEdi)} EDI
          </p>
          <ListeToutes result={result!} />
          <Pagination
            total={result!.total}
            page={result!.page}
            limit={result!.limit}
            unite="commande"
            params={{
              search,
              ...(source ? { source } : {}),
              ...(statutApk ? { statut: statutApk } : {}),
              ...(annulees ? { annulees: 'true' } : {}),
              ...(livraison ? { livraison } : {}),
              ...(periodeStats === 'mois' ? { stats: 'mois' } : {}),
              ...(avecMes && !mes ? { tous: '1' } : {}),
            }}
          />
        </>
      )}
    </div>
  );
}
