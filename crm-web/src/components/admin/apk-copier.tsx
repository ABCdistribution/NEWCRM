'use client';

import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

/** Bouton qui copie une valeur (empreinte SHA-256) dans le presse-papiers ; aucune donnée n'est envoyée. */
export function CopierValeur({ valeur, libelle }: { valeur: string; libelle: string }) {
  const [etat, setEtat] = useState<'repos' | 'copie' | 'echec'>('repos');

  async function copier() {
    try {
      await navigator.clipboard.writeText(valeur);
      setEtat('copie');
    } catch {
      setEtat('echec');
    }
    setTimeout(() => setEtat('repos'), 2000);
  }

  return (
    <button
      type="button"
      onClick={copier}
      aria-label={`Copier ${libelle}`}
      className="inline-flex items-center gap-1 rounded-md border border-neutral-200 px-2 py-1 text-xs font-medium text-neutral-600 transition hover:bg-neutral-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
    >
      {etat === 'copie' ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />}
      <span role="status">{etat === 'copie' ? 'Copié' : etat === 'echec' ? 'Copie impossible' : 'Copier'}</span>
    </button>
  );
}
