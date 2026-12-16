'use client';

import Link from 'next/link';
import { ClipboardCheck } from 'lucide-react';

/**
 * « Nouvelle visite » depuis la fiche magasin : ouvre le questionnaire de
 * visite (checklist, remplissage linéaire, compte rendu) — l'enregistrement
 * crée la visite du magasin.
 */
export function MagasinTourneeButton({ clientId }: { clientId: string }) {
  return (
    <Link
      href={`/clients/${encodeURIComponent(clientId)}/visite`}
      className="inline-flex min-h-9 items-center gap-1.5 rounded-[10px] bg-brand px-4 py-2 text-sm font-semibold text-white transition hover:bg-brand/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand dark:bg-accent dark:focus-visible:outline-accent dark:text-brand dark:hover:bg-accent/80"
    >
      <ClipboardCheck size={15} aria-hidden /> Nouvelle visite
    </Link>
  );
}
