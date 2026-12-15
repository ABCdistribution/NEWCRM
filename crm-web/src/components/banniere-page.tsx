import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

export type ImageBanniere = 'cosmetiques' | 'equipe' | 'planning' | 'prospection' | 'rapport';

/**
 * Titre d'une page, fondu avec le haut du site : le dégradé est porté par la colonne de contenu (classe
 * `.entete-colonne:has(.banniere)` de globals.css) et passe derrière le bandeau du haut ; ici seulement le titre,
 * l'icône, les deux vagues SVG et une illustration WebP à droite (`public/images/<image>.webp`).
 * Couleurs portées par l'espace (jetons `--espace-banniere-*`). Se place en premier dans la page.
 * `sousTitre` : ligne placée sous le titre.
 */
export function BannierePage({
  titre,
  sousTitre,
  icone: Icone,
  image = 'cosmetiques',
}: {
  titre: string;
  sousTitre?: ReactNode;
  icone?: LucideIcon;
  image?: ImageBanniere;
}) {
  return (
    <div className="banniere relative -mt-4 mb-4 flex min-h-[96px] items-center overflow-hidden sm:-mt-6">
      <div className="relative z-[2] flex max-w-2xl items-center gap-4">
        {Icone ? <Icone size={40} strokeWidth={1.75} className="shrink-0 text-brand" aria-hidden /> : null}
        <div>
          <h1 className="m-0 text-[26px] font-bold leading-tight">{titre}</h1>
          {sousTitre ? <div className="banniere-sous mt-0.5 text-sm">{sousTitre}</div> : null}
        </div>
      </div>

      <svg
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 right-0 h-full w-3/4"
        viewBox="0 0 1000 160"
        preserveAspectRatio="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        <path
          d="M0 160 C350 160 450 -50 700 60 S900 100 1000 20 V160 Z"
          style={{ fill: 'var(--espace-banniere-vague-1)' }}
          opacity="0.35"
        />
        <path
          d="M200 160 C500 160 650 20 800 70 S950 30 1000 60 V160 Z"
          style={{ fill: 'var(--espace-banniere-vague-2)' }}
          opacity="0.25"
        />
      </svg>

      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`/images/${image}.webp`}
        alt=""
        className="pointer-events-none absolute bottom-0 right-8 z-[1] h-[92px] w-auto object-contain max-sm:right-2 max-sm:opacity-25"
      />
    </div>
  );
}
