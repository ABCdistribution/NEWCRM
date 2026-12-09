'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu, X } from 'lucide-react';
import type { MenuSection } from '@/lib/menu';

type Espace = 'promoteurs' | 'direction';

/** Sous-titre sous le logo (aucun dans l'espace Direction). */
const SOUS_TITRE: Record<Espace, string | null> = {
  promoteurs: 'Promoteurs',
  direction: null,
};

// Menu sombre : anneau de focus blanc.
const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white';

function isActive(pathname: string, href: string) {
  return href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);
}

/** Marque : grande dans la sidebar, compacte dans la barre mobile. */
function Brand({ espace, compact = false }: { espace: Espace; compact?: boolean }) {
  return (
    <Link
      href="/"
      className={`${FOCUS} ${compact ? 'inline-flex items-center gap-2' : 'flex w-full flex-col items-center justify-center gap-1.5 py-2'}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/logo.png"
        alt="ABC Group"
        className={`${compact ? 'h-10 w-10' : 'h-20 w-20'} select-none rounded-xl object-contain`}
      />
      {SOUS_TITRE[espace] ? <span className="text-xs font-medium text-white/60">{SOUS_TITRE[espace]}</span> : null}
    </Link>
  );
}

/** Vagues violettes au pied du menu (espace Direction) : trois courbes SVG superposées (#352366, #6D3DC5, #9563E8), sans image. */
function Vagues() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute bottom-0 left-0 z-0 h-[100px] w-full">
      <svg viewBox="0 0 240 120" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg" className="block h-full w-full">
        <path d="M0 55 C90 100 150 35 240 25 V120 H0 Z" fill="#352366" />
        <path d="M0 83 C95 130 160 45 240 50 V120 H0 Z" fill="#6D3DC5" />
        <path d="M0 100 C80 140 165 65 240 85 V120 H0 Z" fill="#9563E8" />
      </svg>
    </div>
  );
}

/** Contenu du menu (navigation), partagé sidebar / tiroir mobile. L'utilisateur, la cloche et la déconnexion sont dans le bandeau du haut. */
function MenuPanel({ sections, avecVagues }: { sections: MenuSection[]; avecVagues: boolean }) {
  const pathname = usePathname();

  return (
    <>
      <nav aria-label="Navigation principale" className={`sans-ascenseur relative z-10 flex-1 overflow-y-auto px-3 ${avecVagues ? 'pb-28' : 'pb-4'}`}>
        {sections.map((section, i) => (
          <div key={section.label ?? i} className={i > 0 ? 'mt-5' : ''}>
            {section.label ? (
              <p className="flex items-center gap-3 px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-white/60">
                <span>{section.label}</span>
                <span aria-hidden className="h-px flex-1 bg-white/20" />
              </p>
            ) : null}
            <ul className="flex flex-col gap-0.5">
              {section.items.map((c) => {
                const active = isActive(pathname, c.href);
                return (
                  <li key={c.href}>
                    <Link
                      href={c.href}
                      aria-current={active ? 'page' : undefined}
                      className={`${FOCUS} group flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-[14px] transition ${
                        c.miseEnAvant
                          ? `bg-menu-accent text-navy hover:brightness-95 ${active ? 'font-semibold ring-2 ring-white/50' : 'font-medium'}`
                          : active
                            ? 'menu-actif font-semibold'
                            : 'text-white/90 hover:bg-white/10'
                      }`}
                    >
                      <span className="shrink-0">{c.icon}</span>
                      {c.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
    </>
  );
}

/**
 * Menu latéral unique. Sections et entrées viennent de `construireMenu` (table ROUTES).
 */
export function SideMenu({ espace, sections }: { espace: Espace; sections: MenuSection[] }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const avecVagues = espace === 'direction';

  // Le tiroir se referme à chaque navigation.
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  // Échap ferme le tiroir ; le fond de page ne défile pas tant qu'il est ouvert.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open]);

  // Menu : fond plein sombre de l'espace (jeton menu).
  const surface = 'border-white/10 menu-fond';

  return (
    <>
      {/* ≥ md : sidebar permanente. */}
      <aside className={`sticky top-0 z-20 hidden h-screen w-64 shrink-0 flex-col overflow-hidden border-r md:flex ${surface}`}>
        {avecVagues ? <Vagues /> : null}
        <div className="relative z-10 px-4 py-4">
          <Brand espace={espace} />
        </div>
        <MenuPanel sections={sections} avecVagues={avecVagues} />
      </aside>

      {/* < md : barre supérieure avec hamburger. */}
      <header className={`sticky top-0 z-20 flex items-center gap-2 border-b px-3 py-2.5 md:hidden ${surface}`}>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={`${FOCUS} rounded-lg p-2 text-white transition hover:bg-white/10`}
          aria-label="Ouvrir le menu"
          aria-expanded={open}
        >
          <Menu size={22} />
        </button>
        <div className="flex-1">
          <Brand espace={espace} compact />
        </div>
      </header>

      {/* < md : tiroir coulissant + voile de fond. */}
      {open ? (
        <div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true" aria-label="Menu principal">
          <button type="button" className="absolute inset-0 bg-black/50" aria-label="Fermer le menu" onClick={() => setOpen(false)} />
          <div className={`absolute inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col overflow-hidden border-r shadow-xl ${surface}`}>
            {avecVagues ? <Vagues /> : null}
            <div className="relative z-10 flex items-center justify-between px-4 py-4">
              <Brand espace={espace} />
              <button
                type="button"
                onClick={() => setOpen(false)}
                className={`${FOCUS} rounded-lg p-2 text-white transition hover:bg-white/10`}
                aria-label="Fermer le menu"
              >
                <X size={20} />
              </button>
            </div>
            <MenuPanel sections={sections} avecVagues={avecVagues} />
          </div>
        </div>
      ) : null}
    </>
  );
}
