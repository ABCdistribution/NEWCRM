import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Euro,
  ExternalLink,
  FileText,
  Footprints,
  Handshake,
  Info,
  Mail,
  MapPin,
  MoreHorizontal,
  Phone,
  ShoppingCart,
  Smartphone,
  Store,
  Target,
  TrendingUp,
  User,
} from 'lucide-react';
import { getClient, getClientHistorique, idReprVariants, idSur, listPeriodicites } from '@/lib/api';
import { EDITEURS_CLIENT } from '@/lib/client-roles';
import { requireRole, ROLES_COMMANDES_VISITES, TOUS_ROLES } from '@/lib/roles';
import { getFrequencesPem, getPropositionOuverte } from '@/lib/pem-api';
import { frequenceDuMagasin, ROLES_LECTURE_PROPOSITIONS_PEM, ROLES_SUIVI_PEM, type AvecSuiviPem } from '@/lib/pem';
import { PemSuiviCard } from '@/components/pem-suivi-card';
import { ActiveBadge } from '@/components/badges';
import { CaChart } from '@/components/ca-chart';
import { ClassBadge } from '@/components/class-badge';
import { ContactsCard } from '@/components/contacts-card';
import { ImperatifsCard } from '@/components/imperatifs-card';
import { NotesCard } from '@/components/notes-card';
import { PeriodiciteCard } from '@/components/periodicite-card';
import { BarreObjectif, COULEUR_TEXTE } from '@/components/activite-equipe';
import { ObjectifClientCard } from '@/components/objectif-client-card';
import { calculerObjectifClient } from '@/lib/objectif-client';
import { libelleOngletClient, ongletsClientDisponibles, parseOngletClient, type OngletClient } from '@/lib/client-onglets';
import { lienMailto, lienTel } from '@/lib/contact-liens';
import { euros, niveauObjectif } from '@/lib/activite';
import { lienItineraire } from '@/lib/itineraire';
import { aujourdhuiParis } from '@/lib/planning-dates';

export const metadata = { title: 'Fiche client' };

const DATE_FMT = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
const MOIS = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];

const FOCUS =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand dark:focus-visible:outline-accent';
/** Carte : padding 16 px, arrondi 10 px. */
const card = 'rounded-[10px] bg-white p-4 shadow-card';
const titreCarte = 'flex items-center gap-2 font-semibold';

/** Ligne « libellé / valeur » de l'onglet Informations : les champs vides y restent visibles (« — »). */
function Field({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div>
      <dt className="text-xs text-neutral-500">{label}</dt>
      <dd className="text-sm">{value || '—'}</dd>
    </div>
  );
}

const LIEN_HISTORIQUE = (
  <span className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-brand dark:text-accent">
    Voir l&apos;historique <ArrowRight size={14} aria-hidden />
  </span>
);

/** Carte d'indicateur ; devient un lien (« Voir l'historique → ») quand `href` est fourni. */
function Kpi({ icone, libelle, valeur, href }: { icone: React.ReactNode; libelle: string; valeur: string; href: string }) {
  return (
    <Link href={href} className={`block min-h-[100px] min-w-0 ${card} transition hover:shadow-md ${FOCUS}`}>
      <span className="flex items-center gap-2 text-sm font-medium text-neutral-600">
        <span className="text-brand dark:text-accent" aria-hidden>
          {icone}
        </span>
        {libelle}
      </span>
      <span className="mt-1 block text-2xl font-bold tabular-nums">{valeur}</span>
      {LIEN_HISTORIQUE}
    </Link>
  );
}

/**
 * Carte de CA : réalisé, objectif, barre et pourcentage. La barre colorée n'existe que si l'objectif et le réalisé
 * portent sur la même année (`comparable`) ; sinon barre et pourcentage restent en gris neutre avec l'année de chacun
 * (« CA 2026 · objectif 2027 »). `sansBarreSiAutreAnnee` (CA du mois) : sans objectif de la même année, seul le
 * réalisé s'affiche, sans barre ni pourcentage. Sans objectif du tout, `repli` s'affiche en détail.
 */
function KpiCa({
  icone,
  libelle,
  realise,
  objectif,
  taux,
  comparable,
  anneeObjectif,
  anneeCa,
  repli,
  sansBarreSiAutreAnnee = false,
}: {
  icone: React.ReactNode;
  libelle: string;
  realise: number;
  objectif: number | null;
  taux: number;
  comparable: boolean;
  anneeObjectif: number | null;
  anneeCa: number;
  repli: string;
  sansBarreSiAutreAnnee?: boolean;
}) {
  // Objectif d'une autre année : annuel seulement (jamais de pourcentage de mensuel).
  const autreAnnee = objectif !== null && !comparable;
  const montrerObjectif = objectif !== null && comparable;
  const montrerAnnuelAutreAnnee = autreAnnee && !sansBarreSiAutreAnnee && anneeObjectif !== null;
  const barre = montrerObjectif || montrerAnnuelAutreAnnee;
  const niveau = niveauObjectif(taux);
  return (
    <div className={`min-h-[100px] min-w-0 ${card}`}>
      <span className="flex items-center gap-2 text-sm font-medium text-neutral-600">
        <span className="text-brand dark:text-accent" aria-hidden>
          {icone}
        </span>
        {libelle}
      </span>
      <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-2">
        <p className="text-2xl font-bold tabular-nums">
          {euros(realise)}
          {montrerObjectif && objectif !== null ? (
            <span className="ml-1 text-sm font-normal text-neutral-500">/ {euros(objectif)}</span>
          ) : null}
        </p>
        {montrerObjectif ? (
          <b className={`text-sm tabular-nums ${COULEUR_TEXTE[niveau]}`}>{taux} %</b>
        ) : null}
      </div>
      {montrerObjectif && objectif !== null ? (
        <span className="mt-2 block">
          <BarreObjectif a={{ ca: realise, objectif, tauxPct: taux }} />
        </span>
      ) : null}
      {montrerAnnuelAutreAnnee && objectif !== null ? (
        <>
          <p className="mt-1 text-xs text-neutral-600">
            CA {anneeCa} · objectif {anneeObjectif} : {euros(objectif)}
          </p>
          <span aria-hidden className="mt-2 block h-1.5 w-full overflow-hidden rounded-full bg-neutral-100 dark:bg-navy-800">
            <span className="barre-anim block h-full rounded-full bg-neutral-400" style={{ width: `${Math.min(100, taux)}%` }} />
          </span>
          <p className="mt-1 text-xs text-neutral-500 tabular-nums">{taux} % de l&apos;objectif {anneeObjectif}</p>
        </>
      ) : null}
      {!barre ? <p className="mt-1 text-xs text-neutral-500">{repli}</p> : null}
    </div>
  );
}

export default async function ClientFiche({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ onglet?: string | string[] }>;
}) {
  const acces = await requireRole(TOUS_ROLES);
  if (acces.refuse) return acces.refuse;
  const { me } = acces;

  const { id: idBrut } = await params;
  const id = idSur(idBrut);
  // Boutons d'édition (périodicité, contacts, notes) : mêmes rôles que les Server Actions (MARKETING en lecture seule).
  const peutEditer = EDITEURS_CLIENT.includes(me.role);

  // Commandes, visites et leurs compteurs : pas pour le marketing (l'API les lui refuse aussi).
  const voitCommandesVisites = ROLES_COMMANDES_VISITES.includes(me.role);
  const onglet: OngletClient = parseOngletClient((await searchParams).onglet, voitCommandesVisites);
  const lienOnglet = (o: OngletClient) => `/clients/${encodeURIComponent(id)}?onglet=${o}`;

  const [client, histo, periodicites] = await Promise.all([
    getClient(id),
    voitCommandesVisites ? getClientHistorique(id) : Promise.resolve(null),
    listPeriodicites(),
  ]);
  if (!client) notFound();

  // Suivi PEM : pastille pour tous, interrupteur pour les rôles de la Server Action (la région du DR est jugée par l'API).
  const suiviPem = (client as AvecSuiviPem).suiviPem === true;
  const peutAdministrerPem = ROLES_SUIVI_PEM.includes(me.role);
  const frequences = suiviPem && voitCommandesVisites ? await getFrequencesPem() : null;
  const frequencePem = frequences ? frequenceDuMagasin(frequences, client.niveauClass) : null;
  const propositionPem = suiviPem && ROLES_LECTURE_PROPOSITIONS_PEM.includes(me.role) ? await getPropositionOuverte(client.id) : null;

  // Formes équivalentes de MON code représentant, pour repérer mes commandes.
  const mesCodes = me.idRepr ? idReprVariants(me.idRepr) : [];

  // Objectif de CA comparé au réalisé (année et mois à Paris) : seulement avec l'historique (CA) et un objectif défini.
  // L'objectif retenu peut porter sur une autre année que le CA affiché : la carte le dit explicitement.
  const maintenant = aujourdhuiParis();
  const objectifClient = histo
    ? calculerObjectifClient({
        objectifs: client.objectifs,
        anneeCourante: maintenant.getFullYear(),
        mois: maintenant.getMonth() + 1,
        courbeN: histo.ca.courbeN,
        anneeCa: histo.ca.anneeN,
      })
    : null;
  const caAnnee = histo ? histo.ca.courbeN.reduce((n, v) => n + (Number(v) || 0), 0) : 0;
  const caAnneePrec = histo ? histo.ca.courbeN1.reduce((n, v) => n + (Number(v) || 0), 0) : 0;
  const caMois = histo ? Number(histo.ca.courbeN[maintenant.getMonth()]) || 0 : 0;
  const nbVisites = client._count?.visites ?? histo?.visites.length ?? 0;
  const nbCommandes = client._count?.commandes ?? histo?.commandes.length ?? 0;

  const adresse = [client.adresse1, client.adresse2, client.adresse3].filter(Boolean).join(', ');
  const villeLigne = [client.codePostal, client.ville].filter(Boolean).join(' ');
  const adresseComplete = [adresse, villeLigne].filter(Boolean).join(' · ');
  // Lien de carte externe : adresse encodée par `lienItineraire`.
  const lienCarte = lienItineraire([adresse, villeLigne, client.pays].filter(Boolean).join(', '));
  const nom = client.enseigne || client.raisonSociale;
  const lienTelephone = lienTel(client.tel1);
  const lienMail = lienMailto(client.email);

  const secteur = client.secteur ? `${client.secteur.nom} (${client.secteur.code})` : null;
  const centrale = client.centrale ? `${client.centrale.nom} (${client.centrale.code})` : null;

  const ongletsDispo = ongletsClientDisponibles(voitCommandesVisites);
  const compteurs = voitCommandesVisites ? { visites: nbVisites, commandes: nbCommandes } : null;

  return (
    <div className="flex flex-col gap-4">
      {/* En-tête : fil d'Ariane, pastille magasin, nom, classe, statut, sous-titre ; menu « … » (pas d'action principale) */}
      <header className="flex flex-col gap-2">
        <nav aria-label="Fil d'Ariane" className="flex items-center gap-1.5 text-sm text-neutral-500">
          <Link
            href="/clients"
            className={`rounded-lg p-1 text-neutral-500 transition hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-navy-800 ${FOCUS}`}
            aria-label="Retour aux clients"
          >
            <ArrowLeft size={16} aria-hidden />
          </Link>
          <Link href="/clients" className={`rounded hover:underline ${FOCUS}`}>
            Clients
          </Link>
          <span aria-hidden>/</span>
          <span>Fiche client</span>
          <span aria-hidden>/</span>
          <span aria-current="page" className="font-mono">
            {client.codeAs400}
          </span>
        </nav>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span
              className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[10px] bg-brand/10 text-brand dark:bg-accent/10 dark:text-accent"
              aria-hidden
            >
              <Store size={26} />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="min-w-0 break-words text-2xl font-bold">{nom}</h1>
                {client.niveauClass ? <ClassBadge value={client.niveauClass} size="md" /> : null}
                <ActiveBadge active={client.actif} />
              </div>
              <p className="text-sm text-neutral-500">
                <span className="font-mono">{client.codeAs400}</span>
                {client.raisonSociale ? ` · ${client.raisonSociale}` : ''}
              </p>
            </div>
          </div>

          {ongletsDispo.length > 2 ? (
            <details className="group relative">
              <summary
                className={`flex h-9 w-9 cursor-pointer list-none items-center justify-center rounded-[10px] border border-neutral-200 bg-white text-neutral-600 transition hover:bg-neutral-50 dark:border-navy-700 dark:hover:bg-navy-800 [&::-webkit-details-marker]:hidden ${FOCUS}`}
                aria-label="Plus d'actions"
              >
                <MoreHorizontal size={18} aria-hidden />
              </summary>
              <ul className="absolute right-0 z-10 mt-1 w-52 rounded-[10px] border border-neutral-200 bg-white p-1 text-sm shadow-card dark:border-navy-700">
                {ongletsDispo
                  .filter((o) => o.id !== 'apercu')
                  .map((o) => (
                    <li key={o.id}>
                      <Link
                        href={lienOnglet(o.id)}
                        className={`block rounded-lg px-3 py-2 hover:bg-neutral-100 dark:hover:bg-navy-800 ${FOCUS}`}
                      >
                        {libelleOngletClient(o, compteurs)}
                      </Link>
                    </li>
                  ))}
              </ul>
            </details>
          ) : null}
        </div>
      </header>

      {/* KPI : CA annuel, CA du mois, commandes, visites (rôles de l'historique) */}
      {histo ? (
        <section aria-label="Indicateurs du client" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCa
            icone={<Euro size={16} />}
            libelle={`CA annuel ${histo.ca.anneeN}`}
            realise={caAnnee}
            objectif={objectifClient ? objectifClient.annuel : null}
            taux={objectifClient ? objectifClient.tauxAnnee : 0}
            comparable={objectifClient?.memeAnnee ?? false}
            anneeObjectif={objectifClient?.annee ?? null}
            anneeCa={histo.ca.anneeN}
            repli={`${histo.ca.anneeN - 1} : ${euros(caAnneePrec)}`}
          />
          <KpiCa
            icone={<TrendingUp size={16} />}
            libelle="CA du mois"
            realise={caMois}
            // Objectif mensuel = douzième de l'objectif annuel : seulement quand il porte sur la même année que le CA.
            objectif={objectifClient?.memeAnnee ? objectifClient.mensuel : null}
            taux={objectifClient ? objectifClient.tauxMois : 0}
            comparable={objectifClient?.memeAnnee ?? false}
            anneeObjectif={objectifClient?.annee ?? null}
            anneeCa={histo.ca.anneeN}
            sansBarreSiAutreAnnee
            repli={objectifClient ? `Pas d'objectif mensuel ${histo.ca.anneeN}` : 'Aucun objectif défini'}
          />
          <Kpi
            icone={<ShoppingCart size={16} />}
            libelle="Commandes"
            valeur={String(nbCommandes)}
            href={lienOnglet('commandes')}
          />
          <Kpi icone={<Footprints size={16} />} libelle="Visites" valeur={String(nbVisites)} href={lienOnglet('visites')} />
        </section>
      ) : null}

      {/* Onglets (?onglet=), défilables sur mobile, 44 px */}
      <nav
        aria-label="Sections de la fiche client"
        className="flex h-11 items-stretch gap-1 overflow-x-auto border-b border-neutral-200 dark:border-navy-700"
      >
        {ongletsDispo.map((o) => {
          const courant = o.id === onglet;
          return (
            <Link
              key={o.id}
              href={lienOnglet(o.id)}
              aria-current={courant ? 'page' : undefined}
              className={`flex shrink-0 items-center border-b-[3px] px-3 text-sm font-medium whitespace-nowrap transition ${FOCUS} ${
                courant
                  ? 'border-brand text-brand dark:text-accent'
                  : 'border-transparent text-neutral-600 hover:text-neutral-900'
              }`}
            >
              {libelleOngletClient(o, compteurs)}
            </Link>
          );
        })}
      </nav>

      {voitCommandesVisites && !histo ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300">
          Historique indisponible — l&apos;API est-elle démarrée ?
        </p>
      ) : null}

      {/* Vue d'ensemble : informations et contacts à gauche ; performance, suivi et notes à droite */}
      {onglet === 'apercu' ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[2fr_3fr]">
          <div className="flex min-w-0 flex-col gap-4">
            <section className={card} aria-label="Informations client">
              <h2 className={titreCarte}>
                <Info size={17} className="text-brand dark:text-accent" aria-hidden />
                Informations client
              </h2>
              <dl className="mt-3 flex flex-col gap-2.5 text-sm">
                {adresseComplete ? (
                  <div className="flex items-start gap-2">
                    <dt className="sr-only">Adresse</dt>
                    <MapPin size={15} className="mt-0.5 shrink-0 text-neutral-500" aria-hidden />
                    <dd>
                      {adresse ? <span className="block">{adresse}</span> : null}
                      {villeLigne ? <span className="block">{villeLigne}</span> : null}
                      {lienCarte ? (
                        <a
                          href={lienCarte}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`mt-1 inline-flex items-center gap-1 text-brand hover:underline dark:text-accent ${FOCUS}`}
                        >
                          <ExternalLink size={13} aria-hidden /> Voir l&apos;itinéraire
                          <span className="sr-only"> (nouvel onglet)</span>
                        </a>
                      ) : null}
                    </dd>
                  </div>
                ) : null}
                {client.tel1 ? (
                  <div className="flex items-start gap-2">
                    <dt className="sr-only">Téléphone</dt>
                    <Phone size={15} className="mt-0.5 shrink-0 text-neutral-500" aria-hidden />
                    <dd>
                      {lienTelephone ? (
                        <a href={lienTelephone} className={`hover:underline ${FOCUS}`}>
                          {client.tel1}
                        </a>
                      ) : (
                        client.tel1
                      )}
                      {client.tel2 ? <span className="text-neutral-500"> / {client.tel2}</span> : null}
                    </dd>
                  </div>
                ) : null}
                {client.email ? (
                  <div className="flex items-start gap-2">
                    <dt className="sr-only">Email</dt>
                    <Mail size={15} className="mt-0.5 shrink-0 text-neutral-500" aria-hidden />
                    <dd className="min-w-0 break-words">
                      {lienMail ? (
                        <a href={lienMail} className={`hover:underline ${FOCUS}`}>
                          {client.email}
                        </a>
                      ) : (
                        client.email
                      )}
                    </dd>
                  </div>
                ) : null}
              </dl>
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-neutral-100 pt-3 dark:border-navy-700">
                <Field label="Code client" value={client.codeAs400} />
                <Field label="Forme juridique" value={client.formeEntreprise} />
                <Field label="Secteur" value={secteur} />
                <Field label="Devise" value={client.devise} />
              </dl>
              <Link
                href={lienOnglet('informations')}
                className={`mt-3 inline-flex items-center gap-1.5 border-t border-neutral-100 pt-3 text-sm font-medium text-brand hover:underline dark:border-navy-700 dark:text-accent ${FOCUS}`}
              >
                <FileText size={15} aria-hidden /> Toutes les informations administratives <ArrowRight size={14} aria-hidden />
              </Link>
            </section>

            <ImperatifsCard clientId={client.id} imperatifs={client.imperatif ?? null} peutEditer={peutEditer && !client.horsPerimetre} />

            <ContactsCard clientId={client.id} contacts={client.contacts} peutEditer={peutEditer} />
          </div>

          <div className="flex min-w-0 flex-col gap-4">
            {histo ? (
              <section className={card} aria-label="Performance commerciale">
                <h2 className={titreCarte}>
                  <BarChart3 size={17} className="text-brand dark:text-accent" aria-hidden />
                  Performance commerciale
                  <span className="ml-auto text-sm font-normal text-neutral-500">
                    {histo.ca.anneeN - 1} vs {histo.ca.anneeN}
                  </span>
                </h2>
                <CaChart anneeN={histo.ca.anneeN} courbeN={histo.ca.courbeN} courbeN1={histo.ca.courbeN1} />
              </section>
            ) : null}

            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              {/* Suivi commercial : commercial affecté + périodicité + PEM (composants et actions existants) */}
              <section className={card} aria-label="Suivi commercial">
                <h2 className={titreCarte}>
                  <Handshake size={17} className="text-brand dark:text-accent" aria-hidden />
                  Suivi commercial
                </h2>
                <div className="mt-3 flex flex-col divide-y divide-neutral-100 dark:divide-navy-700 [&>*]:py-3 [&>*:first-child]:pt-0 [&>*:last-child]:pb-0">
                  <div className="flex items-start gap-3">
                    <User size={17} className="mt-0.5 shrink-0 text-neutral-500" aria-hidden />
                    <div className="min-w-0">
                      <p className="text-xs text-neutral-500">Commercial affecté</p>
                      <p className="text-sm font-semibold">
                        {client.commerciaux.length === 0
                          ? 'Non attribué'
                          : client.commerciaux.map((u) => u.displayName).join(', ')}
                      </p>
                    </div>
                  </div>
                  <PeriodiciteCard
                    clientId={client.id}
                    actuelle={client.periodicites[0]?.periodicite ?? null}
                    referentiel={periodicites}
                    peutEditer={peutEditer}
                    integre
                  />
                  <PemSuiviCard
                    clientId={client.id}
                    suiviPem={suiviPem}
                    peutAdministrer={peutAdministrerPem}
                    frequenceSemaines={frequencePem}
                    propositionOuverte={propositionPem}
                    integre
                  />
                </div>
              </section>
              <NotesCard clientId={client.id} notes={client.notes} peutEditer={peutEditer} />
            </div>
          </div>
        </div>
      ) : null}

      {/* Visites */}
      {onglet === 'visites' && histo ? (
        <section className="rounded-[10px] bg-white shadow-card">
          <h2 className={`${titreCarte} border-b border-neutral-100 p-4 dark:border-navy-700`}>
            <Footprints size={17} className="text-brand" aria-hidden />
            Dernières visites
          </h2>
          {histo.visites.length === 0 ? (
            <p className="p-4 text-sm text-neutral-500">Aucune visite enregistrée — elles remonteront de l&apos;app mobile.</p>
          ) : (
            <ul className="divide-y divide-neutral-100 dark:divide-navy-700">
              {histo.visites.map((v) => (
                <li key={v.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{v.promoteur.displayName}</p>
                    <p className="text-xs text-neutral-500">
                      {DATE_FMT.format(new Date(v.createdAt))}
                      {v._count.photos > 0 ? ` · ${v._count.photos} photo${v._count.photos > 1 ? 's' : ''}` : ''}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-2 text-xs">
                    {v.dnAbc != null ? (
                      <span className="rounded-full bg-brand/10 px-2 py-0.5 font-medium text-brand dark:bg-accent/10">
                        DN ABC {v.dnAbc}
                      </span>
                    ) : null}
                    {v.pem ? (
                      <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 font-medium text-emerald-600">PEM</span>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      {/* Commandes */}
      {onglet === 'commandes' && histo ? (
        <section className="rounded-[10px] bg-white shadow-card">
          <h2 className={`${titreCarte} border-b border-neutral-100 p-4 dark:border-navy-700`}>
            <ShoppingCart size={17} className="text-brand" aria-hidden />
            Dernières commandes
          </h2>
          {histo.commandes.length === 0 ? (
            <p className="p-4 text-sm text-neutral-500">Aucune commande pour ce client.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[480px] text-sm">
                <thead className="text-left text-xs text-neutral-500">
                  <tr className="border-b border-neutral-100 dark:border-navy-700">
                    <th className="px-4 py-2 font-medium">N°</th>
                    <th className="px-2 py-2 font-medium">Date</th>
                    <th className="px-2 py-2 font-medium">Repr</th>
                    <th className="px-2 py-2 text-right font-medium">Lignes</th>
                    <th className="px-2 py-2 text-right font-medium">Total</th>
                    <th className="px-4 py-2 text-right font-medium">Statut</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-navy-700">
                  {histo.commandes.map((c) => {
                    const mienne = c.idRepr != null && mesCodes.includes(c.idRepr);
                    return (
                      <tr key={c.id} className="relative hover:bg-neutral-50 dark:hover:bg-navy-800/50">
                        <td className="px-4 py-2.5 font-mono text-xs font-medium text-brand dark:text-accent">
                          <Link
                            href={`/commandes/${encodeURIComponent(c.id)}`}
                            className={`absolute inset-0 ${FOCUS}`}
                            aria-label={`Commande ${c.numero}`}
                          />
                          {c.numero}
                          {c.viaMobile ? (
                            <Smartphone size={11} className="ml-1 inline text-neutral-500" aria-label="Saisie mobile" />
                          ) : null}
                        </td>
                        <td className="px-2 py-2.5 text-neutral-500">
                          {c.dateCommande ? DATE_FMT.format(new Date(c.dateCommande)) : '—'}
                        </td>
                        <td className="px-2 py-2.5">
                          {mienne ? (
                            <span className="rounded-full bg-brand/10 px-2 py-0.5 text-xs font-semibold text-brand dark:bg-accent/10 dark:text-accent">
                              moi
                            </span>
                          ) : (
                            <span className="font-mono text-xs text-neutral-500">{c.idRepr ?? '—'}</span>
                          )}
                        </td>
                        <td className="px-2 py-2.5 text-right text-neutral-500">{c.nbLignes}</td>
                        <td className="px-2 py-2.5 text-right font-medium dark:text-accent">{euros(c.total)}</td>
                        <td className="px-4 py-2.5 text-right">
                          {c.annulee ? (
                            <span className="rounded-full bg-red-500/10 px-2 py-0.5 text-xs font-medium text-red-600">Annulée</span>
                          ) : (
                            <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-600">
                              Validée
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}

      {/* Performances : objectif et CA détaillé mois par mois */}
      {onglet === 'performances' && histo ? (
        <div className="flex flex-col gap-4">
          {objectifClient ? (
            <ObjectifClientCard o={objectifClient} />
          ) : (
            <section className={card}>
              <h2 className={titreCarte}>
                <Target size={17} className="text-brand" aria-hidden />
                Objectif
              </h2>
              <p className="mt-2 text-sm text-neutral-500">Aucun objectif de CA défini pour ce client.</p>
            </section>
          )}
          <section className={card}>
            <h2 className={titreCarte}>CA mensuel — {histo.ca.anneeN - 1} vs {histo.ca.anneeN}</h2>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[420px] text-sm">
                <caption className="sr-only">Chiffre d&apos;affaires mensuel du client</caption>
                <thead className="text-left text-xs text-neutral-500">
                  <tr className="border-b border-neutral-100 dark:border-navy-700">
                    <th scope="col" className="py-2 font-medium">Mois</th>
                    <th scope="col" className="py-2 text-right font-medium">{histo.ca.anneeN - 1}</th>
                    <th scope="col" className="py-2 text-right font-medium">{histo.ca.anneeN}</th>
                    <th scope="col" className="py-2 text-right font-medium">Écart</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-navy-700">
                  {MOIS.map((m, i) => {
                    const n = Number(histo.ca.courbeN[i]) || 0;
                    const n1 = Number(histo.ca.courbeN1[i]) || 0;
                    const ecart = n - n1;
                    return (
                      <tr key={m}>
                        <th scope="row" className="py-2 text-left font-normal">{m}</th>
                        <td className="py-2 text-right tabular-nums text-neutral-500">{euros(n1)}</td>
                        <td className="py-2 text-right font-medium tabular-nums">{euros(n)}</td>
                        <td className="py-2 text-right tabular-nums text-neutral-500">
                          {ecart > 0 ? '+' : ''}
                          {euros(ecart)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t border-neutral-200 font-semibold dark:border-navy-700">
                    <th scope="row" className="py-2 text-left">Total</th>
                    <td className="py-2 text-right tabular-nums">{euros(caAnneePrec)}</td>
                    <td className="py-2 text-right tabular-nums">{euros(caAnnee)}</td>
                    <td className="py-2 text-right tabular-nums">
                      {caAnnee - caAnneePrec > 0 ? '+' : ''}
                      {euros(caAnnee - caAnneePrec)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>
        </div>
      ) : null}

      {/* Informations : données administratives MINOS, lecture seule, champs vides compris */}
      {onglet === 'informations' ? (
        <section className={card}>
          <h2 className={titreCarte}>
            Données administratives
            <span className="ml-auto rounded-full bg-neutral-100 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-neutral-500 dark:bg-navy-800">
              Minos · lecture seule
            </span>
          </h2>
          <dl className="mt-4 grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Code client" value={client.codeAs400} />
            <Field label="Enseigne" value={client.enseigne} />
            <Field label="Raison sociale" value={client.raisonSociale} />
            <Field label="SIRET" value={client.siret} />
            <Field label="Forme d'entreprise" value={client.formeEntreprise} />
            <Field label="EAN client" value={client.eanClient} />
            <Field label="Adresse" value={adresse} />
            <Field label="Code postal" value={client.codePostal} />
            <Field label="Ville" value={client.ville} />
            <Field label="Pays" value={client.pays} />
            <Field label="Langue" value={client.langue} />
            <Field label="Devise" value={client.devise} />
            <Field label="Téléphone 1" value={client.tel1} />
            <Field label="Téléphone 2" value={client.tel2} />
            <Field label="Email" value={client.email} />
            <Field label="Contact 1" value={client.contact1} />
            <Field label="Contact 2" value={client.contact2} />
            <Field label="Contact 3" value={client.contact3} />
            <Field label="Statut commande" value={client.statutCommande} />
            <Field label="Statut livraison" value={client.statutLivre} />
            <Field label="Statut facture" value={client.statutFacture} />
            <Field label="Classe" value={client.niveauClass} />
            <Field label="Secteur" value={secteur} />
            <Field label="Centrale d'achat" value={centrale} />
            <Field label="Créé le" value={DATE_FMT.format(new Date(client.createdAt))} />
            <Field label="Mis à jour le" value={DATE_FMT.format(new Date(client.updatedAt))} />
          </dl>
        </section>
      ) : null}
    </div>
  );
}
