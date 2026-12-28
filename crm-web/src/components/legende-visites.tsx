import { LIBELLE_VISITE, PUCE_VISITE, STATUTS_VISITE } from '@/lib/planning-statut';

export function LegendeVisites() {
  return (
    <>
      {STATUTS_VISITE.map((s) => (
        <span key={s} className="inline-flex items-center gap-1.5">
          <span className={`h-2.5 w-2.5 rounded-sm ${PUCE_VISITE[s]}`} />
          {LIBELLE_VISITE[s]}
        </span>
      ))}
    </>
  );
}
