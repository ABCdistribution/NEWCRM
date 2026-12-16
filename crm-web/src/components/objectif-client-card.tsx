import { Target } from 'lucide-react';
import { euros, niveauObjectif } from '@/lib/activite';
import type { ObjectifClient } from '@/lib/objectif-client';
import { BarreObjectif, COULEUR_TEXTE } from './activite-equipe';

/** Un objectif comparé au réalisé : libellé, montants, taux et barre. */
function Ligne({ libelle, realise, objectif, taux }: { libelle: string; realise: number; objectif: number; taux: number }) {
  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="text-neutral-500">{libelle}</span>
        <b className={`tabular-nums ${COULEUR_TEXTE[niveauObjectif(taux)]}`}>{taux} %</b>
      </div>
      <p className="mt-1 text-lg font-bold tabular-nums">
        {euros(realise)} <span className="text-sm font-normal text-neutral-500">/ {euros(objectif)}</span>
      </p>
      <div className="mt-1.5">
        <BarreObjectif a={{ ca: realise, objectif, tauxPct: taux }} />
      </div>
    </div>
  );
}

/** Fiche client : CA réalisé comparé à l'objectif annuel et à son douzième pour le mois en cours. */
export function ObjectifClientCard({ o, anneeCa }: { o: ObjectifClient; anneeCa: number }) {
  return (
    <section className="rounded-2xl bg-white shadow-card" aria-label="Objectif et réalisé">
      <h2 className="flex items-center gap-2 border-b border-neutral-100 px-5 py-3 font-semibold dark:border-navy-700">
        <Target size={17} className="text-brand" />
        Objectif {o.annee} vs réalisé
      </h2>
      <div className="grid grid-cols-1 gap-5 px-5 py-4 md:grid-cols-2">
        <Ligne libelle={`CA ${anneeCa} / objectif annuel`} realise={o.caAnnee} objectif={o.annuel} taux={o.tauxAnnee} />
        <Ligne libelle="CA du mois / objectif mensuel" realise={o.caMois} objectif={o.mensuel} taux={o.tauxMois} />
      </div>
    </section>
  );
}
