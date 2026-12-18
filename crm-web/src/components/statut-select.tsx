'use client';

import { useRouter } from 'next/navigation';

export type OptionStatut = { href: string; label: string };
export type GroupeStatut = { label: string; options: OptionStatut[] };

/**
 * Liste déroulante de statut : chaque option porte l'adresse déjà calculée par la page serveur (filtres conservés) ;
 * le composant ne fait que naviguer. `valeur` est l'adresse de l'option active.
 */
export function StatutSelect({
  libelle,
  toutes,
  groupes,
  valeur,
}: {
  libelle: string;
  toutes: OptionStatut;
  groupes: GroupeStatut[];
  valeur: string;
}) {
  const router = useRouter();
  return (
    <select
      aria-label={libelle}
      value={valeur}
      onChange={(e) => router.push(e.target.value)}
      className="h-10 rounded-lg border border-neutral-300 bg-white px-3 text-sm outline-none transition focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-brand/30"
    >
      <option value={toutes.href}>{toutes.label}</option>
      {groupes.map((g) => (
        <optgroup key={g.label} label={g.label}>
          {g.options.map((o) => (
            <option key={o.href} value={o.href}>
              {o.label}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}
