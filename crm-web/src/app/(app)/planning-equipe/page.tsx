import { CalendarCog, Repeat } from 'lucide-react';
import { BannierePage } from '@/components/banniere-page';
import Link from 'next/link';
import { listPlannings, listRegles } from '@/lib/api';
import { clientsDuPromoteur, listerUtilisateurs } from '@/lib/equipe';
import { ajouterJours, estUuid, iso, lundiDemande, zoneDe } from '@/lib/equipe-utils';
import { ENCADREMENT, requireRole } from '@/lib/roles';
import { ROUTES } from '@/lib/routes';
import { CARTE, FOCUS, NavSemaine } from '@/components/equipe-ui';
import { PlanningEquipeBoard, SelecteurPromoteur, type JourPlanning } from '@/components/planning-equipe-board';
import { RecurrenceCard } from '@/components/recurrence-card';

export const metadata = { title: "Planning de l'équipe" };

const JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
const JOUR_COURT_AN = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
const JOUR_MOIS = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' });
const JOUR_COURT = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' });

/**
 * Planning de l'équipe (ADMIN, DIRECTION, DR, CS) : visites jour par jour chez les clients, règles de
 * récurrence, relance des visites manquées. Le périmètre est appliqué par l'API (liste des promoteurs
 * et accès au planning) ; l'heure et la consigne d'une visite ne sont pas gérées par l'API.
 */
export default async function PlanningEquipePage({ searchParams }: { searchParams: Promise<{ promoteur?: string; semaine?: string }> }) {
  const acces = await requireRole(ENCADREMENT);
  if (acces.refuse) return acces.refuse;

  // Les fiches « Mon équipe » excluent DIRECTION : on n'affiche le lien (table des routes) qu'aux rôles qui y entrent.
  const peutVoirFiche = ROUTES.find((r) => r.href === '/mon-equipe')?.roles.includes(acces.me.role) ?? false;

  const sp = await searchParams;
  const users = await listerUtilisateurs();
  const promoteurs = (users ?? [])
    .filter((u) => u.role === 'COMMERCIAL' && u.isActive)
    .sort((a, b) => a.displayName.localeCompare(b.displayName));

  const lundi = lundiDemande(sp.semaine);
  const semaine = iso(lundi);
  // Du lundi au samedi (les six jours affichés) : « 14 – 19 déc. 2026 ».
  const samedi = ajouterJours(lundi, 5);
  const semaineLibelle = `${lundi.getMonth() === samedi.getMonth() ? lundi.getDate() : JOUR_MOIS.format(lundi)} – ${JOUR_COURT_AN.format(samedi)}`;

  // L'id demandé doit appartenir à ma liste (déjà filtrée par périmètre) ; sinon on retombe sur le premier promoteur.
  const promo = (estUuid(sp.promoteur) ? promoteurs.find((p) => p.id === sp.promoteur) : null) ?? promoteurs[0] ?? null;

  let contenu: React.ReactNode;
  if (!users) {
    contenu = (
      <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
        Liste des promoteurs indisponible : réessayez dans un instant.
      </p>
    );
  } else if (!promo) {
    contenu = <p className={`${CARTE} px-5 py-8 text-center text-sm text-neutral-500`}>Aucun promoteur dans votre équipe.</p>;
  } else {
    const [visites, clients, regles] = await Promise.all([
      listPlannings(promo.id, semaine, iso(ajouterJours(lundi, 7))),
      clientsDuPromoteur(promo.idRepr),
      listRegles(promo.id),
    ]);
    const jours: JourPlanning[] = JOURS.map((nom, i) => {
      const d = ajouterJours(lundi, i);
      const date = iso(d);
      return {
        nom,
        libelle: JOUR_COURT.format(d),
        date,
        visites: (visites ?? [])
          .filter((v) => v.datePassage.slice(0, 10) === date)
          .map((v) => ({
            id: v.id,
            clientId: v.client.id,
            clientNom: v.client.enseigne.trim(),
            ville: v.client.ville,
            classe: v.client.niveauClass,
            fait: v.fait,
            recurrente: !!v.plannificationId,
          })),
      };
    });
    const base = `/planning-equipe?promoteur=${encodeURIComponent(promo.id)}`;
    const aucunClient = clients.length === 0;
    const aucuneVisite = jours.every((j) => j.visites.length === 0);
    contenu = (
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <SelecteurPromoteur promoteurs={promoteurs.map((p) => ({ id: p.id, nom: p.displayName, zone: zoneDe(p) }))} valeur={promo.id} semaine={semaine} />
            {peutVoirFiche ? (
              <Link href={`/mon-equipe/promoteur/${encodeURIComponent(promo.id)}`} className="text-sm font-medium text-brand underline-offset-2 hover:underline dark:text-accent">
                Voir la fiche
              </Link>
            ) : null}
          </div>
          <NavSemaine
            libelle={semaineLibelle}
            hrefPrec={`${base}&semaine=${iso(ajouterJours(lundi, -7))}`}
            hrefSuiv={`${base}&semaine=${iso(ajouterJours(lundi, 7))}`}
          />
        </div>
        {visites === null ? (
          <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            Planning indisponible pour cette semaine : l&apos;ajout reste possible mais la liste n&apos;est pas à jour.
          </p>
        ) : null}
        {aucunClient && aucuneVisite ? (
          <div className={`${CARTE} flex flex-col items-center gap-1 px-5 py-12 text-center`}>
            <p className="text-base font-semibold">Aucun client rattaché</p>
            <p className="max-w-md text-sm text-neutral-500">{promo.displayName} n&apos;a pas de portefeuille client : aucune visite ne peut être planifiée.</p>
          </div>
        ) : (
          <PlanningEquipeBoard
            promoteurId={promo.id}
            jours={jours}
            clients={clients.map((c) => ({ id: c.id, enseigne: c.enseigne, ville: c.ville, codeAs400: c.codeAs400, niveauClass: c.niveauClass }))}
          />
        )}
        {regles === null ? (
          <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            Règles de récurrence indisponibles pour ce promoteur.
          </p>
        ) : aucunClient ? null : (
          <details className={`${CARTE} group`}>
            <summary className={`flex cursor-pointer list-none items-center gap-2 px-5 py-4 ${FOCUS}`}>
              <Repeat size={16} className="text-brand" aria-hidden />
              <span className="font-semibold">Clients récurrents</span>
              <span className="text-sm text-neutral-500">
                {regles.length} règle{regles.length > 1 ? 's' : ''} active{regles.length > 1 ? 's' : ''}
              </span>
            </summary>
            <div className="px-3 pb-3">
              <RecurrenceCard
                promoteurId={promo.id}
                semaineIso={semaine}
                regles={regles}
                portefeuille={clients.map((c) => ({ id: c.id, enseigne: c.enseigne, ville: c.ville, niveauClass: c.niveauClass }))}
              />
            </div>
          </details>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <BannierePage
        titre="Planning de l'équipe"
        icone={CalendarCog}
        image="planning"
        sousTitre="Planifiez, déplacez ou retirez les visites de vos promoteurs chez leurs clients, et gérez leurs récurrences."
      />
      {contenu}
    </div>
  );
}
