'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import { ArrowRight, CalendarCheck, Search, ShoppingCart, Target, Wallet } from 'lucide-react';
import { euros, libellePeriode, libelleRole } from '@/lib/activite';
import { teinteRegion } from '@/lib/carte-palette';
import { FORMES_REGIONS_FDV, formeRegionFdv } from '@/lib/carte-regions-fdv';
import type { CarteEquipes, CarteRegion } from '@/lib/carte';
import { CaObjectifADate, LigneCa } from './activite-equipe';
import { Avatar } from './avatar';
import { CarteRegionsSvg } from './carte-regions-svg';
import { initiales } from './equipe-ui';

const normaliser = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');

const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? 's' : ''}`;

/** Photo AD du collaborateur (proxy `/avatar/[id]`) ; ses initiales restent affichées tant qu'il n'y en a pas. */
const Photo = ({ id, nom, taille }: { id: string; nom: string; taille: number }) => (
  <Avatar src={`/avatar/${encodeURIComponent(id)}`} initials={initiales(nom)} size={taille} />
);

/**
 * Titre et sous-titre d'une région : « BENELUX Belgique » donne « BENELUX » et « Belgique ».
 * Seul un nom commençant par des MAJUSCULES suivies d'un mot capitalisé est scindé ; les autres noms
 * (« NORD OUEST », « Île-de-France », « Sud Est », « IDF ») restent entiers. À défaut, le sous-titre est celui de la
 * carte (« Belgique » sous « Benelux »).
 */
function scinderNom(r: CarteRegion): { titre: string; sousTitre: string | null } {
  const nom = r.nom.trim();
  const m = /^([A-ZÀ-ÖØ-Þ][A-ZÀ-ÖØ-Þ0-9'’ -]*?)\s+([A-ZÀ-ÖØ-Þ][a-zà-öø-ÿ].*)$/.exec(nom);
  if (m) return { titre: m[1], sousTitre: m[2] };
  return { titre: nom, sousTitre: formeRegionFdv(r.code)?.sousTitre ?? null };
}

/** Rang d'une région dans l'ordre de l'annuaire (celui des formes de la carte) ; les inconnues viennent après. */
const rangRegion = (code: string) => {
  const i = FORMES_REGIONS_FDV.findIndex((f) => f.code === code);
  return i === -1 ? FORMES_REGIONS_FDV.length : i;
};

/** Tuile du mois d'une région : libellé avec son icône, valeur en gros, précision facultative dessous. */
function Tuile({ icone, libelle, valeur, detail = null }: { icone: React.ReactNode; libelle: string; valeur: string; detail?: string | null }) {
  return (
    <div className="rounded-2xl border border-neutral-100 p-4 dark:border-navy-700">
      <dt className="flex items-center gap-1.5 text-sm text-neutral-500">
        <span className="text-brand dark:text-accent">{icone}</span>
        {libelle}
      </dt>
      <dd className="mt-1 text-xl font-bold tabular-nums">{valeur}</dd>
      {detail ? <dd className="text-xs text-neutral-500">{detail}</dd> : null}
    </div>
  );
}

const focus =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand dark:focus-visible:outline-accent';

/**
 * Carte « Les équipes Force de Vente » (DR / ADMIN / DIRECTION) : régions colorées avec effectif,
 * phrase d'introduction (effectif total et nombre de secteurs), recherche par nom,
 * liste des secteurs sous la carte (nom, effectif, flèche) et détail chefs de secteur → promoteurs.
 * Les noms des chefs de secteur et des promoteurs renvoient vers leurs fiches (/mon-equipe/...) UNIQUEMENT
 * quand le rôle de l'utilisateur peut les ouvrir (`ficheChefSecteur`, `fichePromoteur`, calculés côté serveur
 * par `carte-fiches.ts`) : DIRECTION n'a accès à aucune de ces fiches, un lien le mènerait à « Accès
 * refusé ». Sans droit, le nom s'affiche en texte simple. Les pages de destination gardent leurs propres
 * règles d'accès : ces booléens n'évitent que les liens morts, ils ne protègent rien.
 */
export function CarteEquipes({
  data,
  ficheChefSecteur,
  fichePromoteur,
  regionInitiale = null,
  sansCarte = false,
  moiId,
}: {
  data: CarteEquipes;
  ficheChefSecteur: boolean;
  fichePromoteur: boolean;
  /** Région sélectionnée à l'ouverture (aucune par défaut) : sert aux tests et à ouvrir la carte sur une région. */
  regionInitiale?: string | null;
  /**
   * Sans carte de France ni liste des secteurs : les équipes de toutes les régions reçues sont affichées
   * directement, l'une sous l'autre. Pour le directeur régional, qui n'a qu'une ou deux régions.
   */
  sansCarte?: boolean;
  /** Identifiant de l'utilisateur connecté : il n'est pas relisté dans « Direction » (son activité est dans le bandeau du haut). */
  moiId?: string;
}) {
  const [regionId, setRegionId] = useState<string | null>(regionInitiale);
  const [recherche, setRecherche] = useState('');

  // La carte se replie dès qu'une région est choisie : le focus passe alors sur « Régions » du fil d'Ariane (le bouton
  // cliqué disparaît), et revient sur le titre quand on la rouvre. Rien au premier rendu. `preventScroll` : le focus
  // ne doit JAMAIS faire défiler la page (sinon elle remonte à chaque clic sur un filtre).
  const retourRef = useRef<HTMLButtonElement>(null);
  const titreRef = useRef<HTMLHeadingElement>(null);
  const premierRendu = useRef(true);
  useEffect(() => {
    if (premierRendu.current) {
      premierRendu.current = false;
      return;
    }
    (regionId ? retourRef.current : titreRef.current)?.focus({ preventScroll: true });
  }, [regionId === null]); // eslint-disable-line react-hooks/exhaustive-deps

  // Teinte de chaque région : celle de l'annuaire (par code de région), neutre pour une région sans tracé.
  // Ordre fixe, celui de l'annuaire (IDF, Nord-Ouest, Nord-Est, Sud-Est, Sud-Ouest, Benelux, Corse) pour la liste
  // et le détail ; une région que la carte ne connaît pas passe à la fin (par nom).
  const regions = useMemo(
    () =>
      data.regions
        // Régions de l'annuaire sans tracé sur la carte et sans aucun collaborateur (anciennes régions « Centrales »,
        // « Région Est »…) : rien à montrer, elles n'encombrent pas la liste.
        .filter((r) => formeRegionFdv(r.code) !== undefined || r.nbCollaborateurs > 0)
        .map((r) => ({ ...r, couleur: teinteRegion(r.code).point }))
        .sort((a, b) => rangRegion(a.code) - rangRegion(b.code) || a.nom.localeCompare(b.nom, 'fr')),
    [data.regions],
  );

  const basculer = (id: string) => setRegionId((cur) => (cur === id ? null : id));

  const q = normaliser(recherche.trim());
  const aRecherche = q.length > 0;

  // Détail : région sélectionnée, ou toutes les régions si une recherche est en cours.
  const detail = useMemo(() => {
    const sources = regionId ? regions.filter((r) => r.id === regionId) : aRecherche || sansCarte ? regions : [];
    return sources
      .map((r) => {
        const chefs = r.chefsSecteur
          .map((c) => {
            if (!aRecherche) return c;
            const chefOk = normaliser(c.displayName).includes(q);
            const promos = c.promoteurs.filter((p) => normaliser(p.displayName).includes(q));
            if (chefOk) return c;
            return promos.length > 0 ? { ...c, promoteurs: promos } : null;
          })
          .filter((c): c is NonNullable<typeof c> => c !== null);
        // Je ne me liste pas moi-même : mon activité du mois est sous mon nom dans le bandeau du haut.
        const directeurs = r.directeurs.filter((d) => d.id !== moiId && (!aRecherche || normaliser(d.displayName).includes(q)));
        const horsChef = r.promoteursHorsChef.filter((p) => !aRecherche || normaliser(p.displayName).includes(q));
        return { r, directeurs, chefs, horsChef };
      })
      .filter(
        (x) => x.chefs.length > 0 || x.directeurs.length > 0 || x.horsChef.length > 0 || (!aRecherche && (regionId === x.r.id || sansCarte)),
      );
  }, [regions, regionId, aRecherche, q, sansCarte, moiId]);

  return (
    // `reducedMotion="user"` : les animations de déplacement sont coupées pour qui a demandé moins de mouvement.
    <MotionConfig reducedMotion="user">
    <section className="rounded-2xl bg-white p-5 shadow-card" aria-labelledby="carte-equipes-titre">
      {/* Le titre de la page est déjà au-dessus : la recherche prend sa place ; le titre reste pour les lecteurs d'écran
          (nom de la section, et cible du focus quand on rouvre la carte). */}
      <h2 id="carte-equipes-titre" ref={titreRef} tabIndex={-1} className="sr-only">
        Les équipes Force de Vente
      </h2>
      {/* Recherche (pleine largeur, haute comme celle de l'annuaire) + CA réalisé / objectif à date à sa droite */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-stretch">
      <div className="relative min-w-0 flex-1">
        <label htmlFor="carte-recherche" className="sr-only">
          Rechercher un collaborateur
        </label>
        <Search
          size={18}
          className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-neutral-400"
          aria-hidden
        />
        <input
          id="carte-recherche"
          type="search"
          value={recherche}
          onChange={(e) => setRecherche(e.target.value)}
          placeholder="Rechercher un collaborateur par son nom…"
          className={`h-full min-h-12 w-full rounded-2xl border border-neutral-200 bg-neutral-50 py-3.5 pl-12 pr-4 text-sm dark:border-navy-700 dark:bg-navy-900 ${focus}`}
        />
      </div>
      {/* Tuile « CA réalisé / Objectif à date » : seulement quand l'API fournit la donnée (rien d'affiché sinon). */}
      {data.caADate ? <CaObjectifADate donnee={data.caADate} /> : null}
      </div>

      {/* Carte + liste des secteurs : repliées (fondu, réduction, hauteur → 0) dès qu'une région est choisie.
          `initial={false}` : ouvrir la page sur une région n'anime rien. La marge interne laisse la place au halo de la région. */}
      <AnimatePresence initial={false}>
        {regionId === null && !sansCarte ? (
      <motion.div
        key="carte"
        className="-mx-3 mt-1 overflow-hidden px-3 pb-3 pt-3"
        initial={{ opacity: 0, height: 0, scale: 0.94 }}
        animate={{ opacity: 1, height: 'auto', scale: 1 }}
        exit={{ opacity: 0, height: 0, scale: 0.94 }}
        transition={{ duration: 0.4, ease: [0.4, 0, 0.2, 1] }}
      >
        {/* Carte à gauche, panneau des secteurs à droite (empilés sous 1024 px) */}
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="min-w-0 max-w-2xl">
          <CarteRegionsSvg
            titre="Carte des secteurs commerciaux et de leur nombre de collaborateurs"
            regions={regions.map((r) => ({
              id: r.id,
              code: r.code,
              nom: r.nom,
              valeur: r.nbCollaborateurs,
              selectionnee: regionId === r.id,
              attenuee: regionId !== null && regionId !== r.id,
            }))}
            onRegion={basculer}
          />
        </div>

        {/* Secteurs commerciaux : un appui sélectionne le secteur, comme un appui sur la carte. Chaque secteur montre son
            CA du mois comparé à son objectif (le nombre de collaborateurs est sur la carte et dans les pastilles).
            Aucun titre visible : la liste se comprend seule (nom accessible « Secteurs commerciaux »). */}
        <div className="min-w-0">
        {regions.length === 0 ? (
          <p className="mt-4 text-sm text-neutral-400">Aucune région définie pour le moment.</p>
        ) : (
          <ul aria-label="Secteurs commerciaux" className="flex flex-col gap-2">
            {regions.map((r) => {
              const { titre, sousTitre } = scinderNom(r);
              return (
                <li key={r.id}>
                  <button
                    type="button"
                    onClick={() => basculer(r.id)}
                    aria-pressed={regionId === r.id}
                    title={r.nom}
                    className={`block w-full rounded-xl border px-3 py-3 text-left transition ${focus} ${
                      regionId === r.id
                        ? 'border-brand bg-brand/10 dark:border-accent'
                        : 'border-neutral-100 hover:bg-neutral-50 dark:border-navy-700 dark:hover:bg-navy-800'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <span className="h-3.5 w-3.5 shrink-0 rounded-full" style={{ backgroundColor: r.couleur }} aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold uppercase tracking-wide">{titre}</span>
                        {sousTitre ? <span className="block truncate text-xs text-neutral-500">{sousTitre}</span> : null}
                      </span>
                      <ArrowRight size={16} className="shrink-0 text-neutral-400" aria-hidden />
                    </span>
                    <span className="mt-2 block pl-[1.625rem]">
                      <LigneCa a={r.stats} />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        </div>
        </div>
      </motion.div>
        ) : null}
      </AnimatePresence>

      {/* Détail de la région (maquette « page région ») : fil d'Ariane, tuiles du mois, chefs de secteur à gauche et
          tableau des promoteurs à droite. Le focus va sur « Régions » quand la carte se replie (retour à la carte). */}
      <div aria-live="polite" className="mt-5">
        {detail.length === 0 && aRecherche ? (
          <p className="text-sm text-neutral-400">Aucun collaborateur ne correspond à « {recherche.trim()} ».</p>
        ) : null}
        {detail.map(({ r, directeurs, chefs, horsChef }) => {
          // Tous les promoteurs de la région (ceux de ses chefs de secteur puis les autres), les plus gros CA d'abord.
          const promoteurs = [...chefs.flatMap((c) => c.promoteurs), ...horsChef].sort(
            (a, b) => b.ca - a.ca || a.displayName.localeCompare(b.displayName, 'fr'),
          );
          const visites = aRecherche ? promoteurs.reduce((n, p) => n + p.visites, 0) : r.stats.visites;
          return (
          <motion.div
            key={r.id}
            className="mt-4 first:mt-0"
            // Arrive pendant que la carte se replie (léger retard).
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: 0.15, ease: [0.4, 0, 0.2, 1] }}
          >
            {regionId !== null && !sansCarte ? (
              <nav aria-label="Fil d’Ariane" className="text-sm text-neutral-600 dark:text-neutral-300">
                <ol className="flex flex-wrap items-center gap-1.5">
                  <li>
                    <Link href="/" className={`rounded-md hover:underline ${focus}`}>
                      Accueil
                    </Link>
                  </li>
                  <li aria-hidden>/</li>
                  <li>
                    <button
                      ref={retourRef}
                      type="button"
                      onClick={() => setRegionId(null)}
                      className={`rounded-md hover:underline ${focus}`}
                    >
                      Régions
                    </button>
                  </li>
                  <li aria-hidden>/</li>
                  <li aria-current="page">{r.nom}</li>
                </ol>
              </nav>
            ) : null}

            <div className="mt-3 flex flex-wrap items-end justify-between gap-2">
              <div>
                <h3 className="flex items-center gap-2 text-2xl font-bold">
                  <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: r.couleur }} aria-hidden />
                  {r.nom}
                </h3>
                <p className="mt-0.5 text-sm text-neutral-500">
                  {r.nbDirecteurs > 0 ? `${pluriel(r.nbDirecteurs, 'directeur')} · ` : ''}
                  {pluriel(r.nbChefsSecteur, 'chef')} de secteur · {pluriel(r.nbPromoteurs, 'promoteur')}
                </p>
              </div>
              <p className="text-sm font-medium text-neutral-600 dark:text-neutral-300">
                {libellePeriode(data.periode.annee, data.periode.mois)}
              </p>
            </div>

            {/* Tuiles du mois de la région (masquées pendant une recherche : la liste est alors celle des résultats) */}
            {aRecherche ? null : (
              <dl className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Tuile icone={<Wallet size={14} aria-hidden />} libelle="Chiffre d’affaires" valeur={euros(r.stats.ca)} />
                <Tuile icone={<ShoppingCart size={14} aria-hidden />} libelle="Commandes" valeur={String(r.stats.commandes)} />
                <Tuile icone={<CalendarCheck size={14} aria-hidden />} libelle="Visites" valeur={String(r.stats.visites)} />
                <Tuile
                  icone={<Target size={14} aria-hidden />}
                  libelle="Objectif"
                  valeur={r.stats.objectif == null ? 'Non défini' : euros(r.stats.objectif)}
                  detail={r.stats.tauxPct == null ? null : `${r.stats.tauxPct} % atteint`}
                />
              </dl>
            )}

            {directeurs.length > 0 ? (
              <>
                <h4 className="mt-5 text-xs font-medium uppercase tracking-wide text-neutral-400">Direction</h4>
                <ul className="mt-2 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {directeurs.map((d) => (
                    <li key={d.id} className="flex items-center gap-3 rounded-xl border border-neutral-100 p-3 dark:border-navy-700">
                      <Photo id={d.id} nom={d.displayName} taille={40} />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">{d.displayName}</p>
                        <p className="truncate text-xs text-neutral-500">{libelleRole(d.poste, 'Directeur régional')}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}

            {chefs.length === 0 && promoteurs.length === 0 ? (
              <p className="mt-5 text-sm text-neutral-400">Aucun chef de secteur ni promoteur dans cette région.</p>
            ) : (
              <div className="mt-5 grid items-start gap-4 lg:grid-cols-[17rem_minmax(0,1fr)]">
                {/* Chefs de secteur : une carte chacun (CA, commandes, promoteurs rattachés) */}
                <section aria-labelledby={`chefs-${r.id}`} className="rounded-2xl border border-neutral-100 p-3 dark:border-navy-700">
                  <h4 id={`chefs-${r.id}`} className="text-sm font-semibold">
                    Chefs de secteur
                  </h4>
                  {chefs.length === 0 ? (
                    <p className="mt-3 text-sm text-neutral-400">Aucun chef de secteur dans cette région.</p>
                  ) : (
                    <ul className="mt-3 flex flex-col gap-3">
                      {chefs.map((c) => (
                        <li key={c.id} className="rounded-xl border border-neutral-100 p-3 dark:border-navy-700">
                          <div className="flex items-center gap-2.5">
                            <Photo id={c.id} nom={c.displayName} taille={32} />
                            {ficheChefSecteur ? (
                              <Link
                                href={`/mon-equipe/${encodeURIComponent(c.id)}`}
                                className={`min-w-0 truncate rounded-md text-sm font-semibold hover:underline ${focus}`}
                              >
                                {c.displayName}
                              </Link>
                            ) : (
                              <span className="min-w-0 truncate text-sm font-semibold">{c.displayName}</span>
                            )}
                          </div>
                          <p className="mt-3 text-lg font-bold tabular-nums">{euros(c.ca)}</p>
                          <p className="mt-1 text-sm text-neutral-500">{pluriel(c.commandes, 'commande')}</p>
                          <p className="mt-3 border-t border-neutral-100 pt-3 text-sm text-neutral-500 dark:border-navy-700">
                            {pluriel(c.promoteurs.length, 'promoteur')} rattaché{c.promoteurs.length > 1 ? 's' : ''}
                          </p>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                {/* Promoteurs : tableau collaborateur / commandes / CA, les plus gros CA d'abord */}
                <section aria-labelledby={`promos-${r.id}`} className="rounded-2xl border border-neutral-100 p-3 dark:border-navy-700">
                  <h4 id={`promos-${r.id}`} className="text-sm font-semibold">
                    Promoteurs ({promoteurs.length})
                  </h4>
                  {promoteurs.length === 0 ? (
                    <p className="mt-3 text-sm text-neutral-400">Aucun promoteur dans cette région.</p>
                  ) : (
                    <table className="mt-3 w-full text-sm">
                      <thead>
                        <tr className="text-left text-xs text-neutral-500">
                          <th scope="col" className="pb-2 font-normal">
                            Collaborateur
                          </th>
                          <th scope="col" className="pb-2 text-right font-normal">
                            Cmd.
                          </th>
                          <th scope="col" className="pb-2 text-right font-normal">
                            CA
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {promoteurs.map((p) => (
                          <tr key={p.id} className="border-t border-neutral-100 dark:border-navy-700">
                            <td className="py-2.5 pr-2">
                              <div className="flex items-center gap-2.5">
                                <Photo id={p.id} nom={p.displayName} taille={28} />
                                {fichePromoteur ? (
                                  <Link
                                    href={`/mon-equipe/promoteur/${encodeURIComponent(p.id)}`}
                                    className={`min-w-0 truncate rounded-md font-medium hover:underline ${focus}`}
                                  >
                                    {p.displayName}
                                  </Link>
                                ) : (
                                  <span className="min-w-0 truncate font-medium">{p.displayName}</span>
                                )}
                              </div>
                            </td>
                            <td className={`py-2.5 text-right tabular-nums ${p.commandes > 0 ? 'text-brand dark:text-accent' : 'text-neutral-400'}`}>
                              {p.commandes}
                            </td>
                            <td className={`py-2.5 text-right tabular-nums ${p.ca > 0 ? 'font-medium' : 'text-neutral-400'}`}>
                              {euros(p.ca)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                  <p className="mt-3 border-t border-neutral-100 pt-3 text-xs text-neutral-500 dark:border-navy-700">
                    {pluriel(promoteurs.length, 'collaborateur')} · {pluriel(visites, 'visite')} ce mois-ci
                  </p>
                </section>
              </div>
            )}
          </motion.div>
          );
        })}
      </div>
    </section>
    </MotionConfig>
  );
}
