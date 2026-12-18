import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  ArrowLeft,
  MapPin,
  Phone,
  Mail,
  User,
  Target,
  TrendingUp,
  CalendarClock,
  PhoneCall,
  Footprints,
  Sparkles,
  CheckCircle2,
  Store,
} from 'lucide-react';
import { ENCADREMENT, requireRole } from '@/lib/roles';
import { peutEcrireProspects } from '@/lib/prospect-roles';
import { FUSEAU } from '@/lib/planning-dates';
import {
  idSur,
  getProspect,
  getProspectTimeline,
  PROSPECT_STATUTS,
  type OpportuniteRow,
  type ResultatAppel,
} from '@/lib/api';
import { StatutBadge, STATUT_LABELS, SOURCE_LABELS } from '@/components/prospect-badges';
import { ClassBadge } from '@/components/class-badge';
import { ProspectSignature } from '@/components/prospect-signature';
import { ProspectContactActions } from '@/components/prospect-contact-actions';
import {
  ProspectEtapesStepper,
  ProspectNoteForm,
  ProspectPlanifierButton,
} from '@/components/prospect-fiche-actions';
import { ProspectCoordonnees } from '@/components/prospect-coordonnees';
import { ProspectPiecesJointes } from '@/components/prospect-pieces-jointes';
import { listPiecesJointes, listCommerciauxAssignables } from '@/lib/prospect-actions';
import { aPhotoContrat, dnConcurrenceAffichage } from '@/lib/prospect-fiche';

export const metadata = { title: 'Fiche prospect — Direction commerciale' };

const EUR = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const DT = new Intl.DateTimeFormat('fr-FR', { timeZone: FUSEAU, day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const fmt = (d: string | null | undefined) => (d ? DT.format(new Date(d)) : '—');

const APPEL_LABELS: Record<ResultatAppel, string> = {
  REPONDU: 'Répondu',
  SANS_REPONSE: 'Sans réponse',
  MESSAGERIE: 'Messagerie',
  RAPPEL_PREVU: 'Rappel prévu',
};
const APPEL_BADGE: Record<ResultatAppel, string> = {
  REPONDU: 'bg-emerald-500/12 text-emerald-800',
  SANS_REPONSE: 'bg-red-500/12 text-red-800',
  MESSAGERIE: 'bg-amber-500/15 text-amber-800',
  RAPPEL_PREVU: 'bg-sky-500/12 text-sky-800',
};
/** « 4 min 30 » à partir d'une durée en secondes. */
function duree(sec: number): string {
  const m = Math.floor(sec / 60);
  const r = sec % 60;
  return m > 0 ? `${m} min${r ? ` ${r.toString().padStart(2, '0')}` : ''}` : `${sec} s`;
}

const MOTIF_LABELS: Record<string, string> = {
  PRIX: 'Prix', CONCURRENCE: 'Concurrence', PAS_DE_BESOIN: 'Pas de besoin', SANS_REPONSE: 'Sans réponse', AUTRE: 'Autre',
};
const OPP_TYPE_LABELS: Record<string, string> = {
  REFERENCEMENT: 'Référencement', OP: 'OP', MISE_EN_AVANT: 'Mise en avant',
};
const OPP_STATUT_STYLES: Record<string, string> = {
  OUVERTE: 'bg-sky-500/15 text-sky-800',
  GAGNEE: 'bg-emerald-500/15 text-emerald-800',
  PERDUE: 'bg-red-500/15 text-red-800',
  ANNULEE: 'bg-neutral-400/15 text-neutral-700',
};

const card = 'rounded-2xl bg-white shadow-card';
const cardHeader = 'flex items-center gap-2 border-b border-neutral-100 px-5 py-3 font-semibold dark:border-navy-700';

function Info({ icon: Icon, label, value }: { icon: typeof MapPin; label: string; value: string }) {
  return (
    <div className="flex items-start gap-2.5">
      <Icon size={15} className="mt-0.5 shrink-0 text-neutral-400" />
      <div>
        <p className="text-[11px] uppercase tracking-wide text-neutral-400">{label}</p>
        <p className="text-sm">{value}</p>
      </div>
    </div>
  );
}

function OpportuniteLine({ o }: { o: OpportuniteRow }) {
  return (
    <li className="flex items-center gap-3 px-5 py-2.5">
      <Sparkles size={14} className="shrink-0 text-brand/70" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{o.libelle ?? OPP_TYPE_LABELS[o.type] ?? o.type}</p>
        <p className="text-xs text-neutral-400">
          {OPP_TYPE_LABELS[o.type] ?? o.type}
          {o.dateDebut ? ` · ${fmt(o.dateDebut)}` : ''}
          {o.dateFin ? ` → ${fmt(o.dateFin)}` : ''}
        </p>
      </div>
      {o.valeurEstimee != null ? (
        <span className="shrink-0 text-sm font-semibold dark:text-accent">{EUR.format(o.valeurEstimee)}</span>
      ) : null}
      <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${OPP_STATUT_STYLES[o.statut] ?? 'bg-neutral-400/15 text-neutral-700'}`}>
        {o.statut.charAt(0) + o.statut.slice(1).toLowerCase()}
      </span>
    </li>
  );
}

export default async function ProspectDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ erreur?: string }>;
}) {
  // Contrôle de rôle rappelé ici : le layout ne protège pas cette page [id].
  const acces = await requireRole(ENCADREMENT);
  if (acces.refuse) return acces.refuse;
  const { id: idBrut } = await params;
  const { erreur } = await searchParams;
  const id = idSur(idBrut);
  const [p, timeline, pieces] = await Promise.all([getProspect(id), getProspectTimeline(id), listPiecesJointes(id)]);
  if (!p) notFound();
  // Liste des commerciaux à rattacher : lue seulement quand le bloc de signature est affiché.
  const commerciaux = acces.me.role && peutEcrireProspects(acces.me.role) && p.statut === 'GAGNE' && !p.clientId
    ? await listCommerciauxAssignables()
    : [];
  const dn = dnConcurrenceAffichage(p);

  // Écriture (étape, coordonnées, conversion) : ADMIN, DR et CS seulement, comme l'API ; DIRECTION consulte.
  // Notes, appels, emails et pièces jointes restent ouverts à tout l'encadrement.
  const peutEcrire = peutEcrireProspects(acces.me.role);

  // GET /prospects/:id n'inclut pas les opportunités : on les lit dans la timeline (/historique), qui les
  // renvoie en événements OPPORTUNITE. Repli sur p.opportunites si l'API les ajoute un jour à la fiche.
  const opportunitesTimeline = (timeline ?? []).flatMap((e) => (e.type === 'OPPORTUNITE' ? [e.opportunite] : []));
  const opportunites = opportunitesTimeline.length > 0 ? opportunitesTimeline : (p.opportunites ?? []);
  // Timeline unifiée : appels, emails, étapes, notes, visites — les opportunités ont leur carte.
  const evenements = (timeline ?? []).filter((e) => e.type !== 'OPPORTUNITE');

  return (
    <div className="flex flex-col gap-5">
      <Link href="/prospects" className="inline-flex w-fit items-center gap-1 text-sm text-neutral-500 hover:text-brand dark:hover:text-accent">
        <ArrowLeft size={15} /> Retour à la prospection
      </Link>

      {erreur === 'conversion' ? (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          La conversion en client a échoué. Vérifiez que le prospect est à l&apos;étape « Gagné » et réessayez.
        </p>
      ) : erreur === 'role' ? (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          Votre rôle ne permet pas de convertir ce prospect en client (réservé aux chefs de secteur, directeurs
          régionaux et administrateurs).
        </p>
      ) : null}

      {/* En-tête */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-3">
            <ClassBadge value={p.niveauClass ?? null} />
            <h1 className="text-2xl font-bold">{p.enseigne}</h1>
            <StatutBadge value={p.statut} />
            <ProspectContactActions prospectId={p.id} telephone={p.telephone} email={p.email} />
            {p.clientId ? (
              <Link href={`/clients/${p.clientId}`} className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-medium text-emerald-800">
                <CheckCircle2 size={12} /> Converti en client
              </Link>
            ) : null}
          </div>
          <p className="text-sm text-neutral-500">
            {p.raisonSociale}
            {p.source ? ` · Source : ${SOURCE_LABELS[p.source] ?? p.source}` : ''}
          </p>
        </div>

        {/* Actions : planification + conversion */}
        <div className="flex items-center gap-2">
          <ProspectPlanifierButton prospectId={p.id} />
        </div>
      </div>

      {peutEcrire && p.statut === 'GAGNE' && !p.clientId ? (
        <ProspectSignature
          prospectId={p.id}
          commerciaux={commerciaux ?? []}
          commerciauxIndisponibles={commerciaux === null}
          photoContrat={aPhotoContrat(pieces)}
        />
      ) : null}

      {/* Pipeline : étapes cliquables, changement journalisé dans la timeline */}
      <ProspectEtapesStepper prospectId={p.id} statut={p.statut} lectureSeule={!peutEcrire} />

      {/* KPIs */}
      <section className={`grid grid-cols-2 gap-4 ${dn ? 'lg:grid-cols-3' : ''}`}>
        <div className={`${card} p-5`}>
          <div className="flex items-center justify-between">
            <span className="text-sm text-neutral-500">Potentiel CA/an</span>
            <TrendingUp size={17} className="text-brand/70" aria-hidden />
          </div>
          <p className="mt-2 text-2xl font-bold text-brand dark:text-accent">
            {p.potentielCaAnnuel != null ? EUR.format(p.potentielCaAnnuel) : '—'}
          </p>
        </div>
        <div className={`${card} p-5`}>
          <div className="flex items-center justify-between">
            <span className="text-sm text-neutral-500">Probabilité</span>
            <Target size={17} className="text-brand/70" aria-hidden />
          </div>
          <p className="mt-2 text-2xl font-bold text-brand dark:text-accent">
            {p.probabilite != null ? `${p.probabilite}%` : '—'}
          </p>
        </div>
        {dn ? (
          <div className={`${card} col-span-2 p-5 lg:col-span-1`}>
            <div className="flex items-center justify-between">
              <span className="text-sm text-neutral-500">DN concurrence</span>
              <Store size={17} className="text-brand/70" aria-hidden />
            </div>
            <p className="mt-2 text-2xl font-bold text-brand dark:text-accent">{dn.valeur}</p>
            {dn.date || dn.par ? (
              <p className="mt-1 text-xs text-neutral-400">
                {[dn.date, dn.par ? `par ${dn.par}` : ''].filter(Boolean).join(' · ')}
              </p>
            ) : null}
          </div>
        ) : null}
      </section>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Coordonnées */}
        <section className={`${card} lg:col-span-1`}>
          <h2 className={cardHeader}>Coordonnées</h2>
          <div className="flex flex-col gap-4 px-5 py-4">
            <ProspectCoordonnees
              prospectId={p.id}
              coords={{ adresse1: p.adresse1, codePostal: p.codePostal, ville: p.ville, telephone: p.telephone, email: p.email }}
              lectureSeule={!peutEcrire}
            />
            <Info icon={User} label="Responsable" value={p.assignedTo?.displayName ?? '—'} />
            <Info icon={MapPin} label="Secteur" value={p.secteur ? `${p.secteur.nom} (${p.secteur.code})` : '—'} />
            {p.statut === 'PERDU' && p.motifPerte ? (
              <Info icon={Target} label="Motif de perte" value={MOTIF_LABELS[p.motifPerte] ?? p.motifPerte} />
            ) : null}
            <Info icon={CalendarClock} label="Créé le" value={fmt(p.createdAt)} />
          </div>

          {/* Pièces jointes (plaquettes, devis, photos…) */}
          <div className="border-t border-neutral-100 dark:border-navy-700">
            <h3 className="px-5 pt-3.5 text-sm font-semibold">Pièces jointes</h3>
            <ProspectPiecesJointes prospectId={p.id} pieces={pieces ?? []} />
          </div>
        </section>

        {/* Opportunités + Visites */}
        <div className="flex flex-col gap-5 lg:col-span-2">
          <section className={card}>
            <h2 className={cardHeader}>
              <Sparkles size={16} className="text-brand dark:text-accent" />
              Opportunités
              <span className="ml-auto text-xs font-normal text-neutral-400">{opportunites.length}</span>
            </h2>
            {opportunites.length === 0 ? (
              <p className="px-5 py-6 text-sm text-neutral-400">Aucune opportunité pour ce prospect.</p>
            ) : (
              <ul className="divide-y divide-neutral-100 dark:divide-navy-700">
                {opportunites.map((o) => (
                  <OpportuniteLine key={o.id} o={o} />
                ))}
              </ul>
            )}
          </section>

          <section className={card}>
            <h2 className={cardHeader}>
              <CalendarClock size={16} className="text-brand dark:text-accent" />
              Timeline — activité du prospect
              <span className="ml-auto text-xs font-normal text-neutral-400">{evenements.length}</span>
            </h2>
            <div className="border-b border-neutral-100 dark:border-navy-700">
              <ProspectNoteForm prospectId={p.id} />
            </div>
            {evenements.length === 0 ? (
              <p className="px-5 py-6 text-sm text-neutral-400">
                Aucune activité — les appels et visites saisis sur l&apos;app mobile apparaîtront ici.
              </p>
            ) : (
              <ul className="divide-y divide-neutral-100 dark:divide-navy-700">
                {evenements.map((e) =>
                  e.type === 'APPEL' ? (
                    <li key={`a-${e.appel.id}`} className="flex gap-3 px-5 py-3">
                      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-sky-500/12">
                        <PhoneCall size={14} className="text-sky-500" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium">Appel téléphonique</span>
                          <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${APPEL_BADGE[e.appel.resultat]}`}>
                            {APPEL_LABELS[e.appel.resultat]}
                          </span>
                          {e.appel.dureeSec != null ? (
                            <span className="text-xs text-neutral-400">{duree(e.appel.dureeSec)}</span>
                          ) : null}
                          <span className="ml-auto text-xs text-neutral-400">{fmt(e.date)}</span>
                        </div>
                        {e.appel.commentaire ? (
                          <p className="mt-0.5 text-sm text-neutral-500">{e.appel.commentaire}</p>
                        ) : null}
                        {e.appel.auteur ? (
                          <p className="mt-0.5 text-xs text-neutral-400">par {e.appel.auteur.displayName}</p>
                        ) : null}
                      </div>
                    </li>
                  ) : e.type === 'EMAIL' ? (
                    <li key={`m-${e.email.id}`} className="flex gap-3 px-5 py-3">
                      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand/10">
                        <Mail size={14} className="text-brand" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium">Email envoyé</span>
                          {e.email.destinataire ? (
                            <span className="text-xs text-neutral-400">{e.email.destinataire}</span>
                          ) : null}
                          <span className="ml-auto text-xs text-neutral-400">{fmt(e.date)}</span>
                        </div>
                        {e.email.sujet ? <p className="mt-0.5 text-sm text-neutral-500">{e.email.sujet}</p> : null}
                        {e.email.commentaire ? (
                          <p className="mt-0.5 text-xs text-neutral-400">{e.email.commentaire}</p>
                        ) : null}
                        {e.email.auteur ? (
                          <p className="mt-0.5 text-xs text-neutral-400">par {e.email.auteur.displayName}</p>
                        ) : null}
                      </div>
                    </li>
                  ) : e.type === 'ETAPE' ? (
                    <li key={`s-${e.etape.id}`} className="flex gap-3 px-5 py-3">
                      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-amber-500/12">
                        <Target size={14} className="text-amber-500" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium">Changement d&apos;étape</span>
                          <span className="text-xs text-neutral-400">
                            {e.etape.de ? STATUT_LABELS[e.etape.de] : 'Fiche créée'} → <span className="font-semibold text-neutral-600 dark:text-neutral-200">{STATUT_LABELS[e.etape.vers]}</span>
                          </span>
                          <span className="ml-auto text-xs text-neutral-400">{fmt(e.date)}</span>
                        </div>
                        {e.etape.commentaire ? (
                          <p className="mt-0.5 text-xs text-neutral-400">Motif : {e.etape.commentaire}</p>
                        ) : null}
                        {e.etape.auteur ? (
                          <p className="mt-0.5 text-xs text-neutral-400">par {e.etape.auteur.displayName}</p>
                        ) : null}
                      </div>
                    </li>
                  ) : e.type === 'NOTE' ? (
                    <li key={`n-${e.note.id}`} className="flex gap-3 px-5 py-3">
                      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-neutral-500/12">
                        <User size={14} className="text-neutral-500" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium">Note</span>
                          <span className="ml-auto text-xs text-neutral-400">{fmt(e.date)}</span>
                        </div>
                        <p className="mt-0.5 text-sm text-neutral-500">{e.note.remarque}</p>
                        {e.note.auteur ? (
                          <p className="mt-0.5 text-xs text-neutral-400">par {e.note.auteur.displayName}</p>
                        ) : null}
                      </div>
                    </li>
                  ) : (
                    <li key={`v-${e.visite.id}`} className="flex gap-3 px-5 py-3">
                      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-500/12">
                        <Footprints size={14} className="text-emerald-500" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium">Visite de prospection</span>
                          {e.visite.motif ? <span className="text-xs text-neutral-400">{e.visite.motif}</span> : null}
                          <span className="ml-auto text-xs text-neutral-400">{fmt(e.date)}</span>
                        </div>
                        {e.visite.pmcCommentaire ? (
                          <p className="mt-0.5 text-sm text-neutral-500">{e.visite.pmcCommentaire}</p>
                        ) : null}
                        {e.visite.promoteur ? (
                          <p className="mt-0.5 text-xs text-neutral-400">par {e.visite.promoteur.displayName}</p>
                        ) : null}
                      </div>
                    </li>
                  ),
                )}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
