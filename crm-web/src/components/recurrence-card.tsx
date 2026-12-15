'use client';

import { useEffect, useId, useMemo, useState, useTransition } from 'react';
import { ArrowDown, ArrowRight, ArrowUp, ChevronsUpDown, Plus, Repeat, Trash2, X } from 'lucide-react';
import { ClassBadge } from './class-badge';
import { CARTE, FOCUS } from './equipe-ui';
import { creerRegle, supprimerRegle } from '@/lib/planning-equipe-actions';
import { aujourdhuiParis } from '@/lib/planning-dates';
import { FREQUENCES_SEMAINES, JOURS_COURTS, joursDe, libelleFrequence, prochaineOccurrence, rangClasse, resumeRegle } from '@/lib/recurrence-utils';
import type { RegleRecurrence } from '@/lib/api';

export type ClientRegle = { id: string; enseigne: string; ville: string | null; niveauClass: string | null };

const CHAMP = `rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-950 ${FOCUS}`;
const BTN_PRIMAIRE = `inline-flex items-center justify-center gap-1.5 rounded-lg bg-brand px-3 py-2 text-sm font-medium text-white transition hover:opacity-90 disabled:opacity-50 ${FOCUS}`;
const BTN_SECONDAIRE = `inline-flex items-center justify-center gap-1.5 rounded-lg border border-neutral-200 px-3 py-2 text-sm font-medium transition hover:bg-neutral-50 dark:border-navy-700 dark:hover:bg-navy-800 ${FOCUS}`;

const JOUR_COURT_FMT = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const dateIsoDe = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

type Cle = 'client' | 'classe' | 'jours' | 'frequence' | 'prochaine';
type Ligne = { regle: RegleRecurrence; jours: number[]; prochaine: string | null };

/** Fenêtre centrée (création, confirmation) : fond voilé, fermeture par Échap ou clic à côté. */
function Fenetre({ titre, onFermer, children }: { titre: string; onFermer: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const touche = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onFermer();
    };
    document.addEventListener('keydown', touche);
    return () => document.removeEventListener('keydown', touche);
  }, [onFermer]);
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button type="button" aria-label="Fermer" tabIndex={-1} onClick={onFermer} className="absolute inset-0 bg-black/30" />
      <div role="dialog" aria-modal="true" aria-label={titre} className="relative flex max-h-full w-full max-w-lg flex-col gap-4 overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl dark:bg-navy-900">
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-lg font-semibold">{titre}</h2>
          <button type="button" onClick={onFermer} aria-label="Fermer" className={`rounded-lg p-1.5 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-navy-800 ${FOCUS}`}>
            <X size={18} aria-hidden />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Grand panneau latéral (tableau des règles) : fond voilé, fermeture par Échap (sauf si une fenêtre est ouverte par-dessus) ou clic à côté. */
function Tiroir({ titre, actif, onFermer, children }: { titre: string; actif: boolean; onFermer: () => void; children: React.ReactNode }) {
  useEffect(() => {
    if (!actif) return;
    const touche = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onFermer();
    };
    document.addEventListener('keydown', touche);
    return () => document.removeEventListener('keydown', touche);
  }, [actif, onFermer]);
  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <button type="button" aria-label="Fermer" tabIndex={-1} onClick={onFermer} className="absolute inset-0 bg-black/30" />
      <aside role="dialog" aria-modal="true" aria-label={titre} className="relative flex h-full w-full max-w-4xl flex-col gap-3 overflow-y-auto bg-white p-5 shadow-2xl dark:bg-navy-900">
        {children}
      </aside>
    </div>
  );
}

/** Fenêtre « Nouvelle récurrence » : client, jours, fréquence, date de début et résumé de la règle. */
function NouvelleRegle({ promoteurId, semaineIso, portefeuille, dejaRegle, onFermer }: { promoteurId: string; semaineIso: string; portefeuille: ClientRegle[]; dejaRegle: ReadonlySet<string>; onFermer: () => void }) {
  const [recherche, setRecherche] = useState('');
  const [clientId, setClientId] = useState('');
  const [jours, setJours] = useState<number[]>([]);
  const [frequence, setFrequence] = useState(1);
  const [dateDebut, setDateDebut] = useState(semaineIso);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();
  const idRecherche = useId();
  const idClient = useId();
  const idFreq = useId();
  const idDate = useId();

  const filtres = useMemo(() => {
    const q = recherche.trim().toLowerCase();
    return portefeuille.filter((c) => !dejaRegle.has(c.id) && (!q || `${c.enseigne} ${c.ville ?? ''}`.toLowerCase().includes(q))).slice(0, 200);
  }, [portefeuille, recherche, dejaRegle]);
  const resume = resumeRegle(jours, frequence);

  function creer() {
    if (!clientId) return setErreur('Choisissez un client.');
    if (jours.length === 0) return setErreur('Choisissez au moins un jour.');
    if (!dateDebut) return setErreur('Choisissez une date de début.');
    setErreur(null);
    demarrer(async () => {
      const r = await creerRegle({ promoteurId, clientId, jours, recurrence: frequence, dateDebut });
      if (r.error) setErreur(r.error);
      else onFermer();
    });
  }

  return (
    <Fenetre titre="Nouvelle récurrence" onFermer={onFermer}>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={idRecherche} className="text-sm font-semibold">Client</label>
        <input id={idRecherche} type="search" value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Rechercher un client…" className={CHAMP} autoFocus />
        <label htmlFor={idClient} className="sr-only">Client</label>
        <select id={idClient} value={clientId} onChange={(e) => setClientId(e.target.value)} className={CHAMP}>
          <option value="">{filtres.length === 0 ? 'Aucun client trouvé' : `Choisir un client (${filtres.length})`}</option>
          {filtres.map((c) => (
            <option key={c.id} value={c.id}>
              {c.niveauClass ? `[${c.niveauClass}] ` : ''}
              {c.enseigne}
              {c.ville ? ` — ${c.ville}` : ''}
            </option>
          ))}
        </select>
      </div>

      <fieldset className="flex flex-col gap-1.5">
        <legend className="mb-1.5 text-sm font-semibold">Jours de visite</legend>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {JOURS_COURTS.map((jour, idx) => {
            const n = idx + 1;
            const coche = jours.includes(n);
            return (
              <label
                key={jour}
                className={`cursor-pointer select-none rounded-lg border px-2 py-2.5 text-center text-sm transition has-focus-visible:outline has-focus-visible:outline-2 has-focus-visible:outline-brand ${
                  coche ? 'border-brand bg-brand font-semibold text-white' : 'border-neutral-200 hover:bg-neutral-50 dark:border-navy-700 dark:hover:bg-navy-800'
                }`}
              >
                <input type="checkbox" checked={coche} onChange={() => setJours((j) => (j.includes(n) ? j.filter((x) => x !== n) : [...j, n]))} className="sr-only" />
                {jour}
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={idFreq} className="text-sm font-semibold">Répéter la visite : toutes les</label>
        <select id={idFreq} value={frequence} onChange={(e) => setFrequence(Number(e.target.value))} className={CHAMP}>
          {FREQUENCES_SEMAINES.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
        <span className="text-sm">semaine{frequence > 1 ? 's' : ''}</span>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={idDate} className="text-sm font-semibold">Date de début</label>
        <input id={idDate} type="date" value={dateDebut} onChange={(e) => setDateDebut(e.target.value)} className={CHAMP} />
      </div>

      {resume ? (
        <div className="flex items-start gap-2 rounded-xl bg-neutral-50 px-4 py-3 dark:bg-navy-800">
          <Repeat size={16} className="mt-0.5 shrink-0 text-brand" aria-hidden />
          <div>
            <p className="text-sm font-semibold">Résumé de la règle</p>
            <p className="text-sm text-neutral-600 dark:text-neutral-300">{resume}</p>
          </div>
        </div>
      ) : null}

      {erreur ? (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {erreur}
        </p>
      ) : null}

      <div className="flex justify-end gap-2">
        <button type="button" onClick={onFermer} className={BTN_SECONDAIRE}>
          Annuler
        </button>
        <button type="button" onClick={creer} disabled={enCours} className={BTN_PRIMAIRE}>
          {enCours ? 'Création…' : 'Créer la récurrence'}
        </button>
      </div>
    </Fenetre>
  );
}

/** Règles de récurrence d'un promoteur, en tableau de gestion : le serveur génère les visites des semaines à venir. */
export function RecurrenceCard({
  promoteurId,
  semaineIso,
  regles,
  portefeuille,
}: {
  promoteurId: string;
  semaineIso: string; // lundi affiché : date de début proposée pour les nouvelles règles
  regles: RegleRecurrence[];
  portefeuille: ClientRegle[];
}) {
  const [recherche, setRecherche] = useState('');
  const [jour, setJour] = useState(0);
  const [frequence, setFrequence] = useState(0);
  const [tri, setTri] = useState<{ cle: Cle; desc: boolean }>({ cle: 'client', desc: false });
  const [ouvert, setOuvert] = useState(false);
  const [creation, setCreation] = useState(false);
  const [aSupprimer, setASupprimer] = useState<RegleRecurrence | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();
  const idRecherche = useId();
  const idJour = useId();
  const idFreq = useId();

  const dejaRegle = useMemo(() => new Set(regles.map((r) => r.client.id)), [regles]);
  const aujourdhui = dateIsoDe(aujourdhuiParis());
  const lignes: Ligne[] = useMemo(
    () => regles.map((regle) => ({ regle, jours: joursDe(regle.jours), prochaine: prochaineOccurrence(regle, aujourdhui) })),
    [regles, aujourdhui],
  );
  const frequencesPresentes = useMemo(() => [...new Set(regles.map((r) => r.recurrence))].sort((a, b) => a - b), [regles]);

  const affichees = useMemo(() => {
    const q = recherche.trim().toLowerCase();
    const liste = lignes.filter(
      (l) =>
        (!q || `${l.regle.client.enseigne} ${l.regle.client.ville ?? ''}`.toLowerCase().includes(q)) &&
        (jour === 0 || l.jours.includes(jour)) &&
        (frequence === 0 || l.regle.recurrence === frequence),
    );
    const valeur = (l: Ligne): number | string => {
      switch (tri.cle) {
        case 'classe':
          return rangClasse(l.regle.client.niveauClass);
        case 'jours':
          return l.jours[0] ?? 99;
        case 'frequence':
          return l.regle.recurrence;
        case 'prochaine':
          return l.prochaine ?? '9999-99-99';
        default:
          return l.regle.client.enseigne.toLowerCase();
      }
    };
    return [...liste].sort((a, b) => {
      const va = valeur(a);
      const vb = valeur(b);
      const c = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb), 'fr');
      return (tri.desc ? -c : c) || a.regle.client.enseigne.localeCompare(b.regle.client.enseigne, 'fr');
    });
  }, [lignes, recherche, jour, frequence, tri]);

  function trier(cle: Cle) {
    setTri((t) => (t.cle === cle ? { cle, desc: !t.desc } : { cle, desc: false }));
  }

  function retirer(regle: RegleRecurrence) {
    setErreur(null);
    demarrer(async () => {
      const r = await supprimerRegle(regle.id);
      if (r.error) setErreur(r.error);
      setASupprimer(null);
    });
  }

  const entete = (cle: Cle, libelle: string) => (
    <th scope="col" aria-sort={tri.cle === cle ? (tri.desc ? 'descending' : 'ascending') : 'none'} className="px-3 py-2 text-left font-medium">
      <button type="button" onClick={() => trier(cle)} className={`inline-flex items-center gap-1 rounded text-xs font-semibold uppercase tracking-wide ${FOCUS}`}>
        {libelle}
        {tri.cle === cle ? tri.desc ? <ArrowDown size={12} aria-hidden /> : <ArrowUp size={12} aria-hidden /> : <ChevronsUpDown size={12} className="opacity-40" aria-hidden />}
      </button>
    </th>
  );

  return (
    <>
    <section className={`${CARTE} flex items-center gap-3 px-4 py-3`} aria-label="Clients récurrents">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand" aria-hidden>
        <Repeat size={18} />
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="text-base font-semibold">Clients récurrents</h2>
        <p className="text-sm text-neutral-500">
          {regles.length} règle{regles.length > 1 ? 's' : ''} active{regles.length > 1 ? 's' : ''} · Planification automatique
        </p>
      </div>
      <button type="button" onClick={() => setOuvert(true)} aria-haspopup="dialog" className={BTN_SECONDAIRE}>
        Gérer les règles <ArrowRight size={14} aria-hidden />
      </button>
    </section>

    {ouvert ? (
    <Tiroir titre="Clients récurrents" actif={!creation && !aSupprimer} onFermer={() => setOuvert(false)}>
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand/10 text-brand" aria-hidden>
          <Repeat size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold">Clients récurrents</h2>
          <p className="text-sm text-neutral-500">
            {regles.length} règle{regles.length > 1 ? 's' : ''} de planification active{regles.length > 1 ? 's' : ''}
          </p>
        </div>
        <button type="button" onClick={() => setCreation(true)} className={BTN_PRIMAIRE}>
          <Plus size={15} aria-hidden /> Nouvelle règle
        </button>
        <button type="button" onClick={() => setOuvert(false)} aria-label="Fermer" className={`rounded-lg p-1.5 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-navy-800 ${FOCUS}`}>
          <X size={18} aria-hidden />
        </button>
      </div>

      {regles.length > 0 ? (
        <div className="grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
          <div>
            <label htmlFor={idRecherche} className="sr-only">Rechercher un client</label>
            <input id={idRecherche} type="search" value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Rechercher un client…" className={`w-full ${CHAMP}`} />
          </div>
          <div>
            <label htmlFor={idJour} className="sr-only">Filtrer par jour</label>
            <select id={idJour} value={jour} onChange={(e) => setJour(Number(e.target.value))} className={`w-full ${CHAMP}`}>
              <option value={0}>Tous les jours</option>
              {JOURS_COURTS.map((j, i) => (
                <option key={j} value={i + 1}>
                  {j}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor={idFreq} className="sr-only">Filtrer par fréquence</label>
            <select id={idFreq} value={frequence} onChange={(e) => setFrequence(Number(e.target.value))} className={`w-full ${CHAMP}`}>
              <option value={0}>Toutes les fréquences</option>
              {frequencesPresentes.map((n) => (
                <option key={n} value={n}>
                  {libelleFrequence(n)}
                </option>
              ))}
            </select>
          </div>
        </div>
      ) : null}

      {erreur ? (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {erreur}
        </p>
      ) : null}

      {regles.length === 0 ? (
        <p className="py-6 text-center text-sm text-neutral-500">Aucune règle de récurrence.</p>
      ) : affichees.length === 0 ? (
        <p className="py-6 text-center text-sm text-neutral-500">Aucune règle ne correspond à ces filtres.</p>
      ) : (
        <div className={`overflow-x-auto ${enCours ? 'opacity-60' : ''}`}>
          <table className="w-full min-w-[40rem] border-collapse text-sm">
            <thead className="text-neutral-500">
              <tr>
                {entete('client', 'Client')}
                {entete('classe', 'Classe')}
                {entete('jours', 'Jours')}
                {entete('frequence', 'Fréquence')}
                {entete('prochaine', 'Prochaine visite')}
                <th scope="col" className="w-10 px-3 py-2">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {affichees.map(({ regle: r, jours, prochaine }) => (
                <tr key={r.id} className="border-t border-neutral-100 dark:border-navy-700">
                  <td className="px-3 py-2.5">
                    <span className="block max-w-64 truncate font-semibold">{r.client.enseigne}</span>
                    {r.client.ville ? <span className="block truncate text-xs text-neutral-500">{r.client.ville}</span> : null}
                  </td>
                  <td className="px-3 py-2.5">
                    <ClassBadge value={r.client.niveauClass} size="sm" />
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="flex flex-wrap gap-1">
                      {jours.map((j) => (
                        <span key={j} className="rounded-md bg-brand/10 px-1.5 py-0.5 text-xs font-medium text-brand">
                          {JOURS_COURTS[j - 1]}
                        </span>
                      ))}
                    </span>
                  </td>
                  <td className="px-3 py-2.5">{libelleFrequence(r.recurrence)}</td>
                  <td className="px-3 py-2.5 tabular-nums">{prochaine ? JOUR_COURT_FMT.format(new Date(`${prochaine}T00:00:00Z`)) : '—'}</td>
                  <td className="px-3 py-2.5 text-right">
                    <button
                      type="button"
                      disabled={enCours}
                      onClick={() => setASupprimer(r)}
                      className={`rounded-lg p-1.5 text-neutral-400 transition hover:bg-red-50 hover:text-red-600 ${FOCUS}`}
                      aria-label={`Supprimer la récurrence ${r.client.enseigne}`}
                    >
                      <Trash2 size={15} aria-hidden />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {regles.length > 0 ? (
        <p className="text-sm text-neutral-500" aria-live="polite">
          {affichees.length} règle{affichees.length > 1 ? 's' : ''} affichée{affichees.length > 1 ? 's' : ''}
        </p>
      ) : null}

      {creation ? <NouvelleRegle promoteurId={promoteurId} semaineIso={semaineIso} portefeuille={portefeuille} dejaRegle={dejaRegle} onFermer={() => setCreation(false)} /> : null}

      {aSupprimer ? (
        <Fenetre titre="Supprimer la récurrence" onFermer={() => setASupprimer(null)}>
          <p className="text-sm">
            Supprimer la récurrence de <strong>{aSupprimer.client.enseigne}</strong> ? Les visites futures non faites qu&apos;elle a générées seront retirées du planning.
          </p>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setASupprimer(null)} className={BTN_SECONDAIRE}>
              Annuler
            </button>
            <button type="button" disabled={enCours} onClick={() => retirer(aSupprimer)} className={`rounded-lg bg-red-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-50 ${FOCUS}`}>
              {enCours ? 'Suppression…' : 'Supprimer'}
            </button>
          </div>
        </Fenetre>
      ) : null}
    </Tiroir>
    ) : null}
    </>
  );
}
