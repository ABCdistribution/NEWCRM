'use client';

import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Download,
  FileText,
  Package,
  RotateCcw,
  RotateCw,
  Maximize,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import type { BordereauDetail } from '@/lib/api';

/** Libellés des actions saisies par le promoteur (valeurs reprises de l'ancien CRM). */
const ACTIONS: Record<string, { libelle: string; badge: string }> = {
  absent: { libelle: 'absent', badge: 'bg-amber-400/20 text-amber-800' },
  recupere: { libelle: 'récupéré', badge: 'bg-emerald-500/15 text-emerald-800' },
  detruit: { libelle: 'détruit', badge: 'bg-red-500/12 text-red-800' },
};
const libelleAction = (a: string) => ACTIONS[a]?.libelle ?? a;

const DATE_FMT = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Europe/Paris',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
});

/** Échappe une valeur avant de l'insérer dans du HTML construit à la main. */
const ECHAPPEMENTS: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
function esc(valeur: string | number): string {
  return String(valeur).replace(/[&<>"']/g, (c) => ECHAPPEMENTS[c]);
}

/** Visionneuse plein écran : zoom (molette / boutons), rotation 90°, déplacement à la souris. */
function PhotoViewer({ src, alt, onClose }: { src: string; alt: string; onClose: () => void }) {
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [onClose]);

  const reset = () => { setZoom(1); setRotation(0); setPos({ x: 0, y: 0 }); };
  const bump = (d: number) => setZoom((z) => Math.min(6, Math.max(0.4, Math.round((z + d) * 10) / 10)));

  const btn =
    'rounded-lg bg-white/10 p-2.5 text-white transition hover:bg-white/25 focus:outline-none focus:ring-2 focus:ring-white/40';

  return (
    <div
      className="fixed inset-0 z-[90] flex flex-col bg-black/90"
      role="dialog"
      aria-modal="true"
      aria-label="Photo du bordereau"
      onWheel={(e) => bump(e.deltaY < 0 ? 0.2 : -0.2)}
    >
      {/* Barre d'outils */}
      <div className="flex items-center gap-1.5 p-3">
        <span className="mr-auto rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium text-white/90">
          {alt} · {Math.round(zoom * 100)} %
        </span>
        <button type="button" onClick={() => bump(0.4)} className={btn} title="Zoomer" aria-label="Zoomer"><ZoomIn size={18} /></button>
        <button type="button" onClick={() => bump(-0.4)} className={btn} title="Dézoomer" aria-label="Dézoomer"><ZoomOut size={18} /></button>
        <button type="button" onClick={() => setRotation((r) => r - 90)} className={btn} title="Pivoter à gauche" aria-label="Pivoter à gauche"><RotateCcw size={18} /></button>
        <button type="button" onClick={() => setRotation((r) => r + 90)} className={btn} title="Pivoter à droite" aria-label="Pivoter à droite"><RotateCw size={18} /></button>
        <button type="button" onClick={reset} className={btn} title="Réinitialiser la vue" aria-label="Réinitialiser la vue"><Maximize size={18} /></button>
        <button type="button" onClick={onClose} className={btn} title="Fermer (Échap)" aria-label="Fermer"><X size={18} /></button>
      </div>

      {/* Image (déplaçable à la souris) */}
      <div
        className="flex flex-1 items-center justify-center overflow-hidden"
        style={{ cursor: drag.current ? 'grabbing' : 'grab', touchAction: 'none' }}
        onPointerDown={(e) => {
          (e.target as Element).setPointerCapture?.(e.pointerId);
          drag.current = { x: e.clientX, y: e.clientY, px: pos.x, py: pos.y };
        }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          setPos({ x: drag.current.px + e.clientX - drag.current.x, y: drag.current.py + e.clientY - drag.current.y });
        }}
        onPointerUp={() => { drag.current = null; }}
        onPointerCancel={() => { drag.current = null; }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={alt}
          draggable={false}
          className="max-h-[85vh] max-w-[90vw] select-none transition-transform duration-100"
          style={{ transform: `translate(${pos.x}px, ${pos.y}px) scale(${zoom}) rotate(${rotation}deg)` }}
        />
      </div>
    </div>
  );
}

/** Fiche détaillée d'un bordereau de retour : infos, photo (visionneuse) et lignes produits. */
export function RappelDetail({ bordereau }: { bordereau: BordereauDetail }) {
  const router = useRouter();
  const [viewer, setViewer] = useState(false);
  const lignes = bordereau.produits;
  const photoUrl = bordereau.photo ? `/bordereau-photo/${bordereau.id}` : null;

  const exportCsv = () => {
    const header = ['Libellé produit', 'N° lot', 'Code EAN', 'Ref article', 'Qté', 'Action'];
    const rows = lignes.map((l) => [l.libelle, l.lot, l.ean, l.codeProduit, String(l.quantite), libelleAction(l.action)]);
    const csv = [header, ...rows].map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(';')).join('\n');
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${bordereau.numero}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  // « Conversion PDF » : fenêtre imprimable (le navigateur propose Enregistrer en PDF).
  // Toute valeur insérée dans le HTML est échappée : la fenêtre ouverte partage l'origine du CRM.
  const convertirPdf = () => {
    const w = window.open('', '_blank', 'width=900,height=1100');
    if (!w) return;
    w.opener = null;
    const rows = lignes
      .map((l) => `<tr><td>${esc(l.libelle)}</td><td>${esc(l.lot)}</td><td>${esc(l.ean)}</td><td>${esc(l.codeProduit)}</td><td style="text-align:right">${esc(l.quantite)}</td><td>${esc(libelleAction(l.action))}</td></tr>`)
      .join('');
    w.document.write(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>${esc(bordereau.numero)}</title>
      <style>body{font-family:system-ui,sans-serif;margin:32px;color:#222}h1{font-size:20px}dl{display:grid;grid-template-columns:140px 1fr;gap:4px 12px;font-size:13px}dt{font-weight:600}
      table{width:100%;border-collapse:collapse;margin-top:16px;font-size:12px}th,td{border:1px solid #ccc;padding:5px 8px;text-align:left}th{background:#f2f2f2}</style></head><body>
      <h1>Bordereau ${esc(bordereau.numero)} — ${esc(bordereau.lignes)} ligne(s)</h1>
      <dl><dt>Date retour</dt><dd>${esc(DATE_FMT.format(new Date(bordereau.dateRetour)))}</dd>
      <dt>Promoteur</dt><dd>${esc(bordereau.promoteur)}</dd>
      <dt>Client</dt><dd>${esc(bordereau.codeMagasin)} — ${esc(bordereau.magasin)}</dd></dl>
      <table><thead><tr><th>Libellé produit</th><th>N° lot</th><th>Code EAN</th><th>Ref article</th><th>Qté</th><th>Action</th></tr></thead>
      <tbody>${rows}</tbody></table></body></html>`);
    w.document.close();
    w.focus();
    w.print();
  };

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {/* Barre d'en-tête */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-white p-3 shadow-card">
        <Package size={18} className="shrink-0 text-brand dark:text-accent" />
        <h2 className="text-base font-bold">
          Bordereau <span className="font-mono text-brand dark:text-accent">{bordereau.numero}</span>
        </h2>
        <span className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-xs font-semibold text-neutral-500 dark:bg-navy-800 dark:text-neutral-300">
          {bordereau.lignes} ligne{bordereau.lignes > 1 ? 's' : ''}
        </span>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
          >
            <Download size={13} /> Export CSV
          </button>
          <button
            type="button"
            onClick={convertirPdf}
            className="inline-flex items-center gap-1.5 rounded-lg bg-red-700 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-red-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700"
          >
            <FileText size={13} /> Convertir en PDF
          </button>
          <button
            type="button"
            onClick={() => router.push('/qualite')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 px-3 py-1.5 text-xs font-medium text-neutral-600 transition hover:bg-neutral-100 dark:border-navy-700 dark:text-neutral-300 dark:hover:bg-navy-800"
          >
            <ArrowLeft size={13} /> Retour à la liste
          </button>
        </div>
      </div>

      {/* Infos + photo */}
      <div className="rounded-2xl bg-white p-5 shadow-card">
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[160px_minmax(0,1fr)]">
          <dt className="font-semibold">N° bordereau</dt>
          <dd className="font-mono">{bordereau.numero}</dd>
          <dt className="font-semibold">Date retour</dt>
          <dd>{DATE_FMT.format(new Date(bordereau.dateRetour))}</dd>
          <dt className="font-semibold">Promoteur</dt>
          <dd>{bordereau.promoteur}</dd>
          <dt className="font-semibold">Client</dt>
          <dd>{bordereau.codeMagasin} — {bordereau.magasin}</dd>
        </dl>

        {/* Photo : affichée seulement si le bordereau en fournit une (aucun visuel de démonstration livré). */}
        {photoUrl ? (
          <>
            <p className="mt-5 text-sm text-neutral-500">Photo du bordereau</p>
            <button
              type="button"
              onClick={() => setViewer(true)}
              className="group mt-2 overflow-hidden rounded-xl border border-neutral-200 transition hover:border-brand focus:outline-none focus:ring-2 focus:ring-brand/50 dark:border-navy-700 dark:hover:border-accent"
              title="Agrandir la photo (zoom, rotation…)"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={photoUrl}
                alt={`Photo du bordereau ${bordereau.numero}`}
                className="h-64 w-auto transition group-hover:scale-[1.03]"
              />
            </button>
          </>
        ) : null}
      </div>

      {/* Lignes produits */}
      <div>
        <p className="mb-2 text-sm text-neutral-500">Produits</p>
        <div className="overflow-x-auto rounded-2xl bg-white shadow-card">
          <table className="w-full min-w-[820px] text-sm">
            <thead className="border-b border-neutral-100 text-left text-[11px] uppercase tracking-wider text-neutral-400 dark:border-navy-700">
              <tr>
                <th className="px-4 py-2.5 font-medium">Libellé produit</th>
                <th className="px-4 py-2.5 font-medium">N° lot</th>
                <th className="px-4 py-2.5 font-medium">Code EAN</th>
                <th className="px-4 py-2.5 font-medium">Ref article</th>
                <th className="px-4 py-2.5 text-right font-medium">Qté</th>
                <th className="px-4 py-2.5 font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-navy-700">
              {lignes.map((l, i) => (
                <tr key={i} className="hover:bg-neutral-50 dark:hover:bg-navy-800/50">
                  <td className="px-4 py-2.5">{l.libelle}</td>
                  <td className="px-4 py-2.5 font-mono text-xs">{l.lot}</td>
                  <td className="px-4 py-2.5 font-mono text-xs">{l.ean}</td>
                  <td className="px-4 py-2.5 font-mono text-xs">{l.codeProduit}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{l.quantite}</td>
                  <td className="px-4 py-2.5">
                    <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${ACTIONS[l.action]?.badge ?? ''}`}>{libelleAction(l.action)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {viewer && photoUrl ? (
        <PhotoViewer
          src={photoUrl}
          alt={`Bordereau ${bordereau.numero}`}
          onClose={() => setViewer(false)}
        />
      ) : null}
    </div>
  );
}
