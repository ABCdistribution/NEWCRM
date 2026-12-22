'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Trash2 } from 'lucide-react';
import type { SuppressionEtat } from '@/lib/suppression-admin-actions';

/** Bouton « Supprimer » (ADMIN) avec confirmation ; retourne à la liste après suppression. */
export function BoutonSupprimerAdmin({
  action,
  libelle,
  confirmation,
  retour,
}: {
  action: () => Promise<SuppressionEtat>;
  libelle: string;
  confirmation: string;
  retour: string;
}) {
  const router = useRouter();
  const [enCours, demarrer] = useTransition();
  const [message, setMessage] = useState<string | null>(null);

  const cliquer = () => {
    if (!window.confirm(confirmation)) return;
    demarrer(async () => {
      const r = await action();
      if (r.erreur) {
        setMessage(r.erreur);
        return;
      }
      if (r.info) window.alert(r.info);
      router.push(retour);
    });
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={cliquer}
        disabled={enCours}
        className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2.5 text-sm font-medium text-red-600 shadow-card transition hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-red-600 disabled:opacity-50"
      >
        <Trash2 size={16} aria-hidden="true" />
        {enCours ? 'Suppression…' : libelle}
      </button>
      {message ? (
        <p role="alert" className="text-xs text-red-600">
          {message}
        </p>
      ) : null}
    </div>
  );
}
