import { Truck } from 'lucide-react';
import type { EtatLivraisonMagasin } from '@/lib/api';

/** « Pas livré · 30/12 » : libellé court d'un état de livraison. */
export function texteLivraison(l: EtatLivraisonMagasin): string {
  const libelle = { LIVRE: 'Livré', PAS_LIVRE: 'Pas livré', PROBLEME: 'Problème de livraison' }[l.etat];
  return l.datePrevue ? `${libelle} · ${l.datePrevue.slice(8, 10)}/${l.datePrevue.slice(5, 7)}` : libelle;
}

const COULEUR = { LIVRE: 'bg-emerald-100 text-emerald-800', PAS_LIVRE: 'bg-amber-100 text-amber-800', PROBLEME: 'bg-red-100 text-red-700' } as const;
export const PUCE_LIVRAISON = { LIVRE: '🟢', PAS_LIVRE: '🟠', PROBLEME: '🔴' } as const;

export function PastilleLivraison({ l }: { l: EtatLivraisonMagasin | undefined }) {
  if (!l) return null;
  return (
    <span className={`inline-flex items-center gap-1 self-start rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${COULEUR[l.etat]}`}>
      <Truck size={11} className="shrink-0" aria-hidden />
      {texteLivraison(l)}
    </span>
  );
}
