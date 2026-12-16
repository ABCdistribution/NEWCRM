import { Target } from 'lucide-react';
import { euros, niveauObjectif } from '@/lib/activite';
import type { ObjectifClient } from '@/lib/objectif-client';
import { BarreObjectif, COULEUR_TEXTE } from './activite-equipe';

/**
 * Un objectif comparé au réalisé : libellé, montants, taux et barre. `comparable` = faux quand le réalisé et l'objectif
 * portent sur deux années différentes : le taux reste affiché mais en neutre (ni vert ni rouge), jamais comme un avancement.
 */
function Ligne({
  libelle,
  realise,
  objectif,
  taux,
  comparable,
  objectifAnnee,
}: {
  libelle: string;
  realise: number;
  objectif: number;
  taux: number;
  comparable: boolean;
  objectifAnnee: number;
}) {
  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="text-neutral-500">{libelle}</span>
        <b className={`tabular-nums ${comparable ? COULEUR_TEXTE[niveauObjectif(taux)] : 'text-neutral-600'}`}>
          {taux} %{comparable ? '' : ` de l'objectif ${objectifAnnee}`}
        </b>
      </div>
      <p className="mt-1 text-lg font-bold tabular-nums">
        {euros(realise)} <span className="text-sm font-normal text-neutral-500">/ {euros(objectif)}</span>
      </p>
      <div className="mt-1.5">
        {comparable ? (
          <BarreObjectif a={{ ca: realise, objectif, tauxPct: taux }} />
        ) : (
          <span aria-hidden className="block h-1.5 w-full overflow-hidden rounded-full bg-neutral-100 dark:bg-navy-800">
            <span className="barre-anim block h-full rounded-full bg-neutral-400" style={{ width: `${Math.min(100, taux)}%` }} />
          </span>
        )}
      </div>
    </div>
  );
}

/** Fiche client : CA réalisé comparé à l'objectif annuel et à son douzième, en disant l'année de chacun. */
export function ObjectifClientCard({ o }: { o: ObjectifClient }) {
  const comparable = o.memeAnnee;
  return (
    <section className="rounded-[10px] bg-white p-4 shadow-card" aria-label={`Objectif ${o.annee} et réalisé`}>
      <h2 className="flex items-center gap-2 font-semibold">
        <Target size={17} className="text-brand" aria-hidden />
        {comparable ? `Objectif ${o.annee} vs réalisé` : `CA ${o.anneeCa} · objectif ${o.annee}`}
      </h2>
      {comparable ? null : (
        <p className="mt-2 rounded-lg bg-neutral-100 px-3 py-2 text-xs text-neutral-600 dark:bg-navy-800 dark:text-neutral-300">
          L&apos;objectif disponible porte sur {o.annee} ; le réalisé affiché est celui de {o.anneeCa}. Ce rapport indique le
          niveau de CA actuel par rapport à la cible {o.annee}, pas l&apos;avancement de l&apos;objectif {o.annee}.
        </p>
      )}
      <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
        <Ligne
          libelle={comparable ? `CA ${o.anneeCa} / objectif annuel` : `CA ${o.anneeCa} · objectif annuel ${o.annee}`}
          realise={o.caAnnee}
          objectif={o.annuel}
          taux={o.tauxAnnee}
          comparable={comparable}
          objectifAnnee={o.annee}
        />
        <Ligne
          libelle={comparable ? 'CA du mois / objectif mensuel' : `CA du mois ${o.anneeCa} · douzième de l'objectif ${o.annee}`}
          realise={o.caMois}
          objectif={o.mensuel}
          taux={o.tauxMois}
          comparable={comparable}
          objectifAnnee={o.annee}
        />
      </div>
    </section>
  );
}
