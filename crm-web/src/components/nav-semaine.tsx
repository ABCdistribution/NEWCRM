import Link from 'next/link';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';

const BOUTON =
  'inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3.5 py-2 text-sm font-medium text-neutral-700 transition hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-brand dark:border-navy-700 dark:bg-transparent dark:text-neutral-200 dark:hover:bg-navy-800';

/** Adresse de la semaine courante : la même, sans le paramètre `semaine`. */
function sansSemaine(href: string): string {
  const url = new URL(href, 'http://local');
  url.searchParams.delete('semaine');
  return `${url.pathname}${url.search}`;
}

/** Filtre de semaine : « Semaine précédente », « Cette semaine », « Semaine suivante », précédés de la semaine affichée. */
export function NavSemaine({ libelle, hrefPrec, hrefSuiv }: { libelle: string; hrefPrec: string; hrefSuiv: string }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="mr-1 text-sm font-semibold" aria-live="polite">{libelle}</span>
      <Link href={hrefPrec} scroll={false} className={BOUTON}>
        <ChevronLeft size={15} aria-hidden /> Semaine précédente
      </Link>
      <Link href={sansSemaine(hrefPrec)} scroll={false} className={BOUTON}>
        <CalendarDays size={15} aria-hidden /> Cette semaine
      </Link>
      <Link href={hrefSuiv} scroll={false} className={BOUTON}>
        Semaine suivante <ChevronRight size={15} aria-hidden />
      </Link>
    </div>
  );
}
