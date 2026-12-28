'use client';

import { useEffect, useMemo, useState } from 'react';
import { ClassBadge } from './class-badge';
import { CARTE, FOCUS } from './equipe-ui';
import { PastilleLivraison, texteLivraison } from './pastille-livraison-magasin';
import { chercherMagasins, type MagasinTrouve } from '@/lib/planning-equipe-actions';
import type { EtatLivraisonMagasin } from '@/lib/api';

export type MagasinColonne = { id: string; enseigne: string; ville: string | null; codeAs400: string; niveauClass?: string | null };

type Props = {
  magasins: MagasinColonne[];
  livraisons: Record<string, EtatLivraisonMagasin>;
  dejaPlanifies: ReadonlySet<string>;
  onSaisir: (m: MagasinColonne) => void;
  onLacher: () => void;
  onChoisir: (m: MagasinColonne) => void;
};

/**
 * Colonne des magasins à glisser sur un jour : ceux du promoteur, puis (dès 2 caractères) les autres magasins de mon
 * périmètre. Un clic ouvre le choix du jour (écran tactile, clavier).
 */
export function ColonneMagasins({ magasins, livraisons, dejaPlanifies, onSaisir, onLacher, onChoisir }: Props) {
  const [recherche, setRecherche] = useState('');
  const [trouves, setTrouves] = useState<MagasinTrouve[]>([]);
  const q = recherche.trim().toLowerCase();

  const siens = useMemo(() => {
    const liste = q ? magasins.filter((m) => `${m.enseigne} ${m.ville ?? ''} ${m.codeAs400}`.toLowerCase().includes(q)) : magasins;
    return liste.slice(0, 300);
  }, [magasins, q]);

  // Recherche des autres magasins, après une courte pause de saisie.
  useEffect(() => {
    let abandon = false;
    const attente = setTimeout(async () => {
      const r = q.length < 2 ? [] : await chercherMagasins(q);
      if (!abandon) setTrouves(r);
    }, 300);
    return () => {
      abandon = true;
      clearTimeout(attente);
    };
  }, [q]);

  const portefeuille = useMemo(() => new Set(magasins.map((m) => m.id)), [magasins]);
  const autres = q.length < 2 ? [] : trouves.filter((m) => !portefeuille.has(m.id));

  const carte = (m: MagasinColonne) => (
    <li key={m.id}>
      <button
        type="button"
        draggable
        onDragStart={(e) => {
          e.dataTransfer.setData('text/plain', m.id);
          e.dataTransfer.effectAllowed = 'copy';
          onSaisir(m);
        }}
        onDragEnd={onLacher}
        onClick={() => onChoisir(m)}
        aria-label={`Planifier ${m.enseigne}${m.ville ? `, ${m.ville}` : ''}${livraisons[m.id] ? `, ${texteLivraison(livraisons[m.id])}` : ''}`}
        className={`flex w-full cursor-grab flex-col gap-0.5 rounded-lg border border-neutral-200 px-2 py-1.5 text-left transition hover:border-brand active:cursor-grabbing dark:border-navy-700 ${FOCUS}`}
      >
        <span className="flex items-center gap-1.5">
          {m.niveauClass ? <ClassBadge value={m.niveauClass} size="xs" /> : null}
          <span className="min-w-0 flex-1 truncate text-xs font-semibold">{m.enseigne}</span>
        </span>
        {m.ville ? <span className="truncate text-[11px] text-neutral-500">{m.ville}</span> : null}
        <PastilleLivraison l={livraisons[m.id]} />
        {dejaPlanifies.has(m.id) ? <span className="text-[10px] font-medium text-violet-600">Déjà planifié cette semaine</span> : null}
      </button>
    </li>
  );

  return (
    <aside aria-label="Magasins à planifier" className={`${CARTE} flex max-h-[34rem] w-full shrink-0 flex-col gap-2 p-3 lg:w-64`}>
      <h3 className="text-sm font-semibold">Magasins ({magasins.length})</h3>
      <input
        type="search"
        value={recherche}
        onChange={(e) => setRecherche(e.target.value)}
        aria-label="Rechercher un magasin"
        placeholder="Nom, ville, code…"
        className={`rounded-lg border border-neutral-200 px-3 py-2 text-sm dark:border-navy-700 dark:bg-navy-900 ${FOCUS}`}
      />
      <p className="text-[11px] text-neutral-500">Glissez un magasin sur un jour. Cherchez pour en ajouter un d&apos;un autre portefeuille.</p>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <ul className="flex flex-col gap-1.5">{siens.map(carte)}</ul>
        {siens.length === 0 ? <p className="py-2 text-xs text-neutral-500">Aucun magasin du promoteur.</p> : null}
        {autres.length > 0 ? (
          <>
            <h4 className="mt-3 mb-1.5 text-xs font-semibold uppercase tracking-wide text-neutral-400">Autres magasins</h4>
            <ul className="flex flex-col gap-1.5">{autres.map(carte)}</ul>
          </>
        ) : null}
      </div>
    </aside>
  );
}
