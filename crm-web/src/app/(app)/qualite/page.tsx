import Link from 'next/link';
import { ArrowRight, PackageX, ShieldAlert } from 'lucide-react';
import { BannierePage } from '@/components/banniere-page';
import { RappelsBoard } from '@/components/rappels-board';
import { countArticles, getBordereaux } from '@/lib/api';
import { requireRole, TOUS_ROLES } from '@/lib/roles';

export const metadata = { title: 'Qualité & rappels produits' };

/** Qualité : bordereaux de retour, et un bouton vers la liste des produits en rappel (page Produits filtrée). */
export default async function QualitePage() {
  const acces = await requireRole(TOUS_ROLES);
  if (acces.refuse) return acces.refuse;

  // Seul le nombre de produits en rappel est lu ici ; la liste complète vit dans /produits?rappel=1.
  const [nbRappels, bordereaux] = await Promise.all([countArticles({ rappel: true }), getBordereaux()]);

  return (
    <div className="flex flex-col gap-4">
      <BannierePage titre="Qualité & Rappels Produits" icone={ShieldAlert} />

      <Link
        href="/produits?rappel=1"
        className="flex flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 transition hover:bg-red-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-400 dark:hover:bg-red-950/50"
      >
        <PackageX size={18} aria-hidden />
        <span className="min-w-0 flex-1">
          {nbRappels === null ? (
            'Produits en rappel'
          ) : nbRappels === 0 ? (
            'Aucun produit en rappel actuellement'
          ) : (
            <>
              <strong>{nbRappels}</strong> produit{nbRappels > 1 ? 's' : ''} en rappel
            </>
          )}
          <span className="block text-xs opacity-80">
            À contrôler en linéaire à chaque visite : retirer du rayon et joindre au prochain bordereau de retour.
          </span>
        </span>
        <span className="inline-flex items-center gap-1.5 font-semibold">
          Voir la liste des produits
          <ArrowRight size={16} aria-hidden />
        </span>
      </Link>

      <RappelsBoard bordereaux={bordereaux ?? []} />
    </div>
  );
}
