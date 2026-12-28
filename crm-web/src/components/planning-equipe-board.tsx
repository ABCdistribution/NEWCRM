'use client';

import { useEffect, useId, useMemo, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, BellRing, CheckCircle2, ChevronDown, Plus, Repeat, Trash2, X } from 'lucide-react';
import { Avatar } from './avatar';
import { ClassBadge } from './class-badge';
import { CARTE, FOCUS, initiales } from './equipe-ui';
import { ajouterVisite, deplacerVisite, relancerVisite, supprimerVisite } from '@/lib/planning-equipe-actions';
import { aujourdhuiParis } from '@/lib/planning-dates';
import { CARTE_VISITE, LIBELLE_VISITE, statutVisite } from '@/lib/planning-statut';
import { LegendeVisites } from './legende-visites';
import { ColonneMagasins, type MagasinColonne } from './colonne-magasins';
import { PastilleLivraison, PUCE_LIVRAISON, texteLivraison } from './pastille-livraison-magasin';
import type { EtatLivraisonMagasin } from '@/lib/api';

export type VisiteJour = { id: string; clientId: string; clientNom: string; ville: string | null; classe: string | null; fait: boolean; faitParAutre?: boolean; faitPar?: string | null; recurrente: boolean };
export type JourPlanning = { nom: string; libelle: string; date: string; visites: VisiteJour[] };
export type ClientChoix = { id: string; enseigne: string; ville: string | null; codeAs400: string; niveauClass?: string | null };

function dateLocale(): string {
  const d = aujourdhuiParis();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const CHAMP = `rounded-lg border border-neutral-200 bg-white px-2.5 py-2 text-sm dark:border-navy-700 dark:bg-navy-950 ${FOCUS}`;
const BTN_PRIMAIRE = `inline-flex items-center justify-center gap-1.5 rounded-lg bg-brand px-3 py-2 text-sm font-medium text-white transition hover:opacity-90 disabled:opacity-50 ${FOCUS}`;

/** Sélecteur de promoteur (avatar, nom, secteur) : met à jour `?promoteur=` et conserve la semaine. */
export function SelecteurPromoteur({ promoteurs, valeur, semaine }: { promoteurs: { id: string; nom: string; zone: string }[]; valeur: string; semaine: string }) {
  const router = useRouter();
  const [ouvert, setOuvert] = useState(false);
  const racine = useRef<HTMLDivElement>(null);
  const courant = promoteurs.find((p) => p.id === valeur) ?? promoteurs[0];

  useEffect(() => {
    if (!ouvert) return;
    const clic = (e: MouseEvent) => {
      if (!racine.current?.contains(e.target as Node)) setOuvert(false);
    };
    const touche = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOuvert(false);
    };
    document.addEventListener('mousedown', clic);
    document.addEventListener('keydown', touche);
    return () => {
      document.removeEventListener('mousedown', clic);
      document.removeEventListener('keydown', touche);
    };
  }, [ouvert]);

  if (!courant) return null;
  const ligne = (p: { id: string; nom: string; zone: string }) => (
    <>
      <Avatar src={`/avatar/${encodeURIComponent(p.id)}`} initials={initiales(p.nom)} size={32} />
      <span className="min-w-0 flex-1 text-left">
        <span className="block truncate text-sm font-semibold">{p.nom}</span>
        <span className="block truncate text-xs text-neutral-500">{p.zone}</span>
      </span>
    </>
  );
  return (
    <div ref={racine} className="relative w-full sm:w-72">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={ouvert}
        aria-label={`Promoteur : ${courant.nom}`}
        onClick={() => setOuvert((o) => !o)}
        className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 shadow-card ${FOCUS}`}
      >
        {ligne(courant)}
        <ChevronDown size={16} className="shrink-0 text-neutral-400" aria-hidden />
      </button>
      {ouvert ? (
        <ul role="listbox" aria-label="Promoteurs" className="absolute left-0 right-0 z-20 mt-1 max-h-80 overflow-y-auto rounded-xl bg-white p-1 shadow-card ring-1 ring-neutral-200 dark:ring-navy-700">
          {promoteurs.map((p) => (
            <li key={p.id} role="option" aria-selected={p.id === courant.id}>
              <button
                type="button"
                onClick={() => {
                  setOuvert(false);
                  if (p.id !== courant.id) router.push(`/planning-equipe?promoteur=${encodeURIComponent(p.id)}&semaine=${encodeURIComponent(semaine)}`, { scroll: false });
                }}
                className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-neutral-50 dark:hover:bg-navy-800 ${p.id === courant.id ? 'bg-brand/10' : ''} ${FOCUS}`}
              >
                {ligne(p)}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

type Panneau = { type: 'ajout'; date: string; magasin?: ClientChoix } | { type: 'visite'; id: string } | null;

/** Contenu du panneau « Planifier une visite » : jour, recherche (enseigne, ville, code) puis client. */
function FormulaireAjout({ promoteurId, dateInitiale, jours, clients, livraisons, dejaPlanifies, clientInitial = '', onErreur, onFini }: { clientInitial?: string; promoteurId: string; dateInitiale: string; jours: JourPlanning[]; clients: ClientChoix[]; livraisons: Record<string, EtatLivraisonMagasin>; dejaPlanifies: ReadonlySet<string>; onErreur: (m: string | null) => void; onFini: () => void }) {
  const [date, setDate] = useState(dateInitiale);
  const [recherche, setRecherche] = useState('');
  const [clientId, setClientId] = useState(clientInitial);
  const [enCours, demarrer] = useTransition();
  const idJour = useId();
  const idRecherche = useId();
  const idClient = useId();

  const filtres = useMemo(() => {
    const q = recherche.trim().toLowerCase();
    const liste = q ? clients.filter((c) => `${c.enseigne} ${c.ville ?? ''} ${c.codeAs400}`.toLowerCase().includes(q)) : clients;
    // Le magasin choisi dans la colonne reste proposé, même au-delà des 200 premiers.
    const choisi = clients.find((c) => c.id === clientInitial);
    const debut = liste.slice(0, 200);
    return choisi && !debut.includes(choisi) ? [choisi, ...debut] : debut;
  }, [clients, recherche, clientInitial]);

  function valider() {
    if (!clientId) {
      onErreur('Choisissez un client.');
      return;
    }
    onErreur(null);
    demarrer(async () => {
      const r = await ajouterVisite(promoteurId, clientId, date);
      if (r.error) onErreur(r.error);
      else onFini();
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <label htmlFor={idJour} className="text-xs font-semibold uppercase tracking-wide text-neutral-400">Jour</label>
        <select id={idJour} value={date} onChange={(e) => setDate(e.target.value)} className={CHAMP}>
          {jours.map((j) => (
            <option key={j.date} value={j.date}>
              {j.nom} {j.libelle}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor={idRecherche} className="text-xs font-semibold uppercase tracking-wide text-neutral-400">Client</label>
        <input id={idRecherche} type="search" value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Rechercher un client…" className={CHAMP} autoFocus />
        <label htmlFor={idClient} className="sr-only">Client à visiter</label>
        <select id={idClient} value={clientId} onChange={(e) => setClientId(e.target.value)} className={CHAMP}>
          <option value="">{filtres.length === 0 ? 'Aucun client trouvé' : `Choisir un client (${filtres.length})`}</option>
          {filtres.map((c) => (
            <option key={c.id} value={c.id}>
              {c.niveauClass ? `[${c.niveauClass}] ` : ''}
              {c.enseigne}
              {c.ville ? ` — ${c.ville}` : ''}
              {livraisons[c.id] ? ` · 🚚 ${PUCE_LIVRAISON[livraisons[c.id].etat]} ${texteLivraison(livraisons[c.id])}` : ''}
              {dejaPlanifies.has(c.id) ? ' (déjà planifié cette semaine)' : ''}
            </option>
          ))}
        </select>
      </div>
      <button type="button" onClick={valider} disabled={enCours} className={BTN_PRIMAIRE}>
        {enCours ? 'Ajout…' : 'Ajouter la visite'}
      </button>
    </div>
  );
}

/** Contenu du panneau d'une visite : état, changement de jour, relance (visite manquée) et suppression. */
function DetailVisite({ v, jours, dateCourante, aujourdhui, onErreur, onInfo, onFini }: { v: VisiteJour; jours: JourPlanning[]; dateCourante: string; aujourdhui: string; onErreur: (m: string | null) => void; onInfo: (m: string | null) => void; onFini: () => void }) {
  const statut = statutVisite(v, dateCourante, aujourdhui);
  const manquee = statut === 'manquee';
  const [enCours, demarrer] = useTransition();
  const [confirme, setConfirme] = useState(false);
  const idJour = useId();

  return (
    <div className={`flex flex-col gap-4 ${enCours ? 'opacity-60' : ''}`}>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {v.classe ? <ClassBadge value={v.classe} size="xs" /> : null}
        {v.ville ? <span className="text-neutral-500">{v.ville}</span> : null}
        {v.fait ? (
          <span className="inline-flex items-center gap-1 text-emerald-700"><CheckCircle2 size={14} aria-hidden /> Effectuée</span>
        ) : null}
        {manquee ? (
          <span className="inline-flex items-center gap-1 text-red-600"><AlertCircle size={14} aria-hidden /> {LIBELLE_VISITE.manquee}</span>
        ) : null}
        {statut === 'autre' ? (
          <span className="inline-flex items-center gap-1 text-cyan-700"><CheckCircle2 size={14} aria-hidden /> {v.faitPar ? `Effectuée par ${v.faitPar}` : LIBELLE_VISITE.autre}</span>
        ) : null}
        {v.recurrente ? (
          <span className="inline-flex items-center gap-1 text-neutral-500"><Repeat size={13} aria-hidden /> Récurrente</span>
        ) : null}
      </div>
      {v.fait ? null : (
        <>
          <div className="flex flex-col gap-1">
            <label htmlFor={idJour} className="text-xs font-semibold uppercase tracking-wide text-neutral-400">Jour</label>
            <select
              id={idJour}
              value={dateCourante}
              disabled={enCours}
              onChange={(e) => {
                onErreur(null);
                const date = e.target.value;
                demarrer(async () => {
                  const r = await deplacerVisite(v.id, date);
                  if (r.error) onErreur(r.error);
                  else onFini();
                });
              }}
              className={CHAMP}
            >
              {jours.map((j) => (
                <option key={j.date} value={j.date}>
                  {j.nom} {j.libelle}
                </option>
              ))}
            </select>
          </div>
          {manquee ? (
            <button
              type="button"
              disabled={enCours}
              onClick={() => {
                onErreur(null);
                onInfo(null);
                demarrer(async () => {
                  const r = await relancerVisite(v.id);
                  if (r.error) onErreur(r.error);
                  else {
                    onInfo(`Relance envoyée au promoteur pour ${v.clientNom}.`);
                    onFini();
                  }
                });
              }}
              className={BTN_PRIMAIRE}
            >
              <BellRing size={14} aria-hidden /> Relancer le promoteur
            </button>
          ) : null}
          {confirme ? (
            <div className="flex gap-2">
              <button
                type="button"
                disabled={enCours}
                onClick={() => {
                  onErreur(null);
                  demarrer(async () => {
                    const r = await supprimerVisite(v.id);
                    if (r.error) onErreur(r.error);
                    else onFini();
                    setConfirme(false);
                  });
                }}
                className={`flex-1 rounded-lg bg-red-600 px-3 py-2 text-sm font-medium text-white ${FOCUS}`}
              >
                Retirer la visite
              </button>
              <button type="button" onClick={() => setConfirme(false)} className={`rounded-lg border border-neutral-200 px-3 py-2 text-sm dark:border-navy-700 ${FOCUS}`}>
                Non
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirme(true)}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg border border-neutral-200 px-3 py-2 text-sm text-red-600 transition hover:bg-red-50 dark:border-navy-700 dark:hover:bg-red-950/40 ${FOCUS}`}
            >
              <Trash2 size={14} aria-hidden /> Supprimer la visite
            </button>
          )}
        </>
      )}
    </div>
  );
}

/** Calendrier de la semaine d'un promoteur : une colonne par jour, visites déplaçables d'un jour à l'autre (glisser-déposer). */
export function PlanningEquipeBoard({ promoteurId, jours, clients, livraisons }: { promoteurId: string; jours: JourPlanning[]; clients: ClientChoix[]; livraisons: Record<string, EtatLivraisonMagasin> }) {
  const [erreur, setErreur] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [panneau, setPanneau] = useState<Panneau>(null);
  const [glisse, setGlisse] = useState<string | null>(null);
  const [survol, setSurvol] = useState<string | null>(null);
  const [magasinGlisse, setMagasinGlisse] = useState<MagasinColonne | null>(null);
  const [, deplacer] = useTransition();
  const aujourdhui = dateLocale();

  // Clients déjà planifiés cette semaine (repère dans la liste d'ajout) et chiffres de la semaine.
  const dejaPlanifies = useMemo(() => new Set(jours.flatMap((j) => j.visites.map((v) => v.clientId))), [jours]);
  const toutes = jours.flatMap((j) => j.visites.map((v) => ({ v, date: j.date })));

  const visiteOuverte = panneau?.type === 'visite' ? toutes.find((x) => x.v.id === panneau.id) ?? null : null;
  // Le panneau d'une visite se ferme de lui-même si la visite disparaît (supprimée, ou semaine changée).
  const panneauAffiche: Panneau = panneau?.type === 'visite' && !visiteOuverte ? null : panneau;

  useEffect(() => {
    if (!panneauAffiche) return;
    const touche = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPanneau(null);
    };
    document.addEventListener('keydown', touche);
    return () => document.removeEventListener('keydown', touche);
  }, [panneauAffiche]);

  function deposer(date: string) {
    if (magasinGlisse) {
      const { id: clientId } = magasinGlisse;
      setMagasinGlisse(null);
      setSurvol(null);
      setErreur(null);
      setInfo(null);
      deplacer(async () => {
        const r = await ajouterVisite(promoteurId, clientId, date);
        if (r.error) setErreur(r.error);
      });
      return;
    }
    const id = glisse;
    setGlisse(null);
    setSurvol(null);
    const source = toutes.find((x) => x.v.id === id);
    if (!id || !source || source.date === date || source.v.fait) return;
    setErreur(null);
    setInfo(null);
    deplacer(async () => {
      const r = await deplacerVisite(id, date);
      if (r.error) setErreur(r.error);
    });
  }

  const titrePanneau = panneauAffiche?.type === 'ajout' ? 'Planifier une visite' : (visiteOuverte?.v.clientNom ?? '');

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-semibold">Calendrier hebdomadaire</h2>
        <button
          type="button"
          disabled={clients.length === 0}
          onClick={() => setPanneau({ type: 'ajout', date: jours.find((j) => j.date >= aujourdhui)?.date ?? jours[0].date })}
          className={BTN_PRIMAIRE}
        >
          <Plus size={15} aria-hidden /> Planifier une visite
        </button>
      </div>

      {info ? (
        <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {info}
        </p>
      ) : null}
      {erreur ? (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/30 dark:text-red-300">
          {erreur}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-4 text-xs text-neutral-500">
        <LegendeVisites />
      </div>

      <div className="flex flex-col items-start gap-4 lg:flex-row">
      <ColonneMagasins
        magasins={clients}
        livraisons={livraisons}
        dejaPlanifies={dejaPlanifies}
        onSaisir={setMagasinGlisse}
        onLacher={() => {
          setMagasinGlisse(null);
          setSurvol(null);
        }}
        onChoisir={(m) => setPanneau({ type: 'ajout', date: jours.find((j) => j.date >= aujourdhui)?.date ?? jours[0].date, magasin: m })}
      />
      <div className={`${CARTE} w-full min-w-0 flex-1 overflow-x-auto`}>
        <div className="grid min-w-[46rem] grid-cols-6 divide-x divide-neutral-100 dark:divide-navy-700">
          {jours.map((j) => {
            const courant = j.date === aujourdhui;
            return (
              <section
                key={j.date}
                aria-label={`${j.nom} ${j.libelle}${courant ? " (aujourd'hui)" : ''}`}
                onDragOver={(e) => {
                  if (!glisse && !magasinGlisse) return;
                  e.preventDefault();
                  setSurvol(j.date);
                }}
                onDragLeave={() => setSurvol((s) => (s === j.date ? null : s))}
                onDrop={(e) => {
                  e.preventDefault();
                  deposer(j.date);
                }}
                className={`flex min-h-[26rem] flex-col ${courant ? 'bg-brand/5' : ''} ${survol === j.date ? 'bg-brand/10' : ''}`}
              >
                <header className="flex flex-col items-center gap-1 px-2 py-3">
                  <span className={`text-xs font-medium uppercase tracking-wide ${courant ? 'text-brand' : 'text-neutral-400'}`}>{j.nom.slice(0, 3)}</span>
                  <span className={`flex h-8 w-8 items-center justify-center rounded-full text-lg font-semibold tabular-nums ${courant ? 'bg-brand text-white' : ''}`}>{Number(j.date.slice(8, 10))}</span>
                </header>
                <ul className="flex flex-1 flex-col gap-2 px-2 pb-2">
                  {j.visites.map((v) => {
                    const statut = statutVisite(v, j.date, aujourdhui);
                    return (
                      <li key={v.id}>
                        <button
                          type="button"
                          draggable={!v.fait}
                          onDragStart={(e) => {
                            e.dataTransfer.setData('text/plain', v.id);
                            e.dataTransfer.effectAllowed = 'move';
                            setGlisse(v.id);
                          }}
                          onDragEnd={() => {
                            setGlisse(null);
                            setSurvol(null);
                          }}
                          onClick={() => setPanneau({ type: 'visite', id: v.id })}
                          aria-label={`${v.clientNom}, ${LIBELLE_VISITE[statut]}${statut === 'autre' && v.faitPar ? ` : ${v.faitPar}` : ''}${v.ville ? `, ${v.ville}` : ''}${livraisons[v.clientId] ? `, ${texteLivraison(livraisons[v.clientId])}` : ''} : ouvrir la visite`}
                          className={`flex w-full flex-col gap-0.5 rounded-lg border-l-4 px-2 py-1.5 text-left transition hover:shadow-sm ${CARTE_VISITE[statut]} ${glisse === v.id ? 'opacity-40' : ''} ${FOCUS}`}
                        >
                          <span className="flex items-center gap-1.5">
                            {v.classe ? <ClassBadge value={v.classe} size="xs" /> : null}
                            <span className="min-w-0 flex-1 truncate text-xs font-semibold">{v.clientNom}</span>
                            {v.recurrente ? <Repeat size={11} className="shrink-0 text-neutral-400" aria-label="Visite récurrente" /> : null}
                          </span>
                          {v.ville ? <span className="truncate text-[11px] text-neutral-500">{v.ville}</span> : null}
                          {statut === 'autre' && v.faitPar ? <span className="truncate text-[11px] font-medium text-cyan-700 dark:text-cyan-300">Fait par {v.faitPar}</span> : null}
                          <PastilleLivraison l={livraisons[v.clientId]} />
                        </button>
                      </li>
                    );
                  })}
                </ul>
                {clients.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => setPanneau({ type: 'ajout', date: j.date })}
                    aria-label={`Ajouter une visite le ${j.nom} ${j.libelle}`}
                    className={`mx-2 mb-2 flex items-center justify-center rounded-lg border border-dashed border-neutral-300 py-1.5 text-neutral-400 transition hover:border-brand hover:text-brand dark:border-navy-700 ${FOCUS}`}
                  >
                    <Plus size={14} aria-hidden />
                  </button>
                ) : null}
              </section>
            );
          })}
        </div>
      </div>
      </div>

      {panneauAffiche ? (
        <div className="fixed inset-0 z-40 flex justify-end">
          <button type="button" aria-label="Fermer le panneau" onClick={() => setPanneau(null)} className="absolute inset-0 bg-black/30" tabIndex={-1} />
          <aside role="dialog" aria-modal="true" aria-label={titrePanneau} className="relative flex h-full w-full max-w-sm flex-col gap-4 overflow-y-auto bg-white p-5 shadow-2xl dark:bg-navy-900">
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-lg font-semibold">{titrePanneau}</h2>
              <button type="button" onClick={() => setPanneau(null)} aria-label="Fermer" className={`rounded-lg p-1.5 text-neutral-500 hover:bg-neutral-100 dark:hover:bg-navy-800 ${FOCUS}`}>
                <X size={18} aria-hidden />
              </button>
            </div>
            {panneauAffiche.type === 'ajout' ? (
              <FormulaireAjout
                key={`${panneauAffiche.date}-${panneauAffiche.magasin?.id ?? ''}`}
                promoteurId={promoteurId}
                dateInitiale={panneauAffiche.date}
                jours={jours}
                clients={
                  panneauAffiche.magasin && !clients.some((c) => c.id === panneauAffiche.magasin!.id)
                    ? [panneauAffiche.magasin, ...clients]
                    : clients
                }
                clientInitial={panneauAffiche.magasin?.id}
                livraisons={livraisons}
                dejaPlanifies={dejaPlanifies}
                onErreur={setErreur}
                onFini={() => setPanneau(null)}
              />
            ) : visiteOuverte ? (
              <DetailVisite
                key={visiteOuverte.v.id}
                v={visiteOuverte.v}
                jours={jours}
                dateCourante={visiteOuverte.date}
                aujourdhui={aujourdhui}
                onErreur={setErreur}
                onInfo={setInfo}
                onFini={() => setPanneau(null)}
              />
            ) : null}
          </aside>
        </div>
      ) : null}
    </div>
  );
}
