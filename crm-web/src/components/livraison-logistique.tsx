import type { LivraisonLogistiqueResume } from '@/lib/api';
import { detailLivraison, groupeLivraison, libelleLivraison } from '@/lib/livraison-logistique';

/** Suivi logistique (DeliveryFlow) : pastille du groupe et ligne de détail. Rien (« — ») sans suivi. */
export function LivraisonLogistique({ livraison }: { livraison?: LivraisonLogistiqueResume | null }) {
  if (!livraison) return <span className="text-neutral-300">—</span>;
  const detail = detailLivraison(livraison);
  const stale = livraison.fraicheur?.stale === true;
  return (
    <span className="inline-flex flex-col items-start gap-0.5" title={livraison.statut}>
      <span
        className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${groupeLivraison(livraison.groupe).classes}`}
      >
        {libelleLivraison(livraison)}
        {stale ? (
          <span
            role="img"
            aria-label="Données non à jour"
            title="Données non à jour"
            className="size-1.5 rounded-full bg-amber-500"
          />
        ) : null}
      </span>
      {detail ? <span className="text-xs text-neutral-500">{detail}</span> : null}
    </span>
  );
}
