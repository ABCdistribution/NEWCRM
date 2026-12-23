'use client';

import { BannierePage } from '@/components/banniere-page';
import { useActionState, useEffect, useState, useTransition } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { CalendarDays, Eye, EyeOff, FileText, Image as ImageIcon, Newspaper, Pencil, Plus, Trash2, User, X } from 'lucide-react';
import type { News, NewsPage } from '@/lib/news';
import { ACCEPT_FICHIER_NEWS, estImageNews, estPdfNews, tailleLisible, urlFichierNews } from '@/lib/news-fichier';
import { saveNews, setNewsPubliee, deleteNews, type NewsFormState } from '@/lib/news-actions';

const DATE_FMT = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
const INITIAL: NewsFormState = { error: null };

const focus = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand dark:focus-visible:outline-accent';
const field =
  'w-full rounded-lg border border-neutral-200 bg-white px-3 py-2 text-sm outline-none transition focus:border-brand dark:border-navy-700 dark:bg-navy-950';
const btnPrimary = `inline-flex items-center gap-1.5 rounded-xl bg-brand px-3 py-2 text-sm font-medium text-white transition hover:bg-brand/90 disabled:opacity-60 dark:bg-accent dark:text-brand dark:hover:bg-accent/80 ${focus}`;
const btnGhost = `inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 px-3 py-1.5 text-sm transition hover:bg-neutral-100 disabled:opacity-60 dark:border-navy-700 dark:hover:bg-navy-800 ${focus}`;

const btnIcone = `inline-flex items-center rounded-lg border border-neutral-200 p-2 transition hover:bg-neutral-100 disabled:opacity-60 dark:border-navy-700 dark:hover:bg-navy-800 ${focus}`;

function dateNews(n: News): string {
  return DATE_FMT.format(new Date(n.publieeAt ?? n.createdAt));
}

/** Image de la news : le fichier envoyé (relayé par /news-fichier) prime sur l'adresse saisie. */
function srcImage(n: News): string | null {
  if (estImageNews(n.fichier)) return urlFichierNews(n.id, `${n.updatedAt}-${n.fichier?.taille}`);
  return n.imageUrl;
}

function Thumb({ news }: { news: News }) {
  const src = srcImage(news);
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-11 w-14 shrink-0 rounded-lg border border-neutral-100 object-cover dark:border-navy-700" />;
  }
  const Icone = estPdfNews(news.fichier) ? FileText : ImageIcon;
  return (
    <span className="flex h-11 w-14 shrink-0 items-center justify-center rounded-lg bg-brand/10 text-brand dark:text-accent" aria-hidden>
      <Icone size={18} />
    </span>
  );
}

/** Lien « Ouvrir le PDF » : nouvel onglet, le PDF vient de /news-fichier (jamais de contenu HTML). */
function LienPdf({ news }: { news: News }) {
  if (!news.fichier || !estPdfNews(news.fichier)) return null;
  return (
    <a
      href={urlFichierNews(news.id, `${news.updatedAt}-${news.fichier.taille}`)}
      target="_blank"
      rel="noopener noreferrer"
      className={`mt-3 inline-flex max-w-full items-center gap-2 rounded-full bg-brand/10 px-3 py-1.5 text-sm font-medium text-brand transition hover:bg-brand/20 dark:text-accent ${focus}`}
    >
      <FileText size={15} aria-hidden className="shrink-0" />
      <span className="truncate">Ouvrir le PDF ({news.fichier.nom}, {tailleLisible(news.fichier.taille)})</span>
    </a>
  );
}

function Pastille({ publiee }: { publiee: boolean }) {
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
        publiee ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'
      }`}
    >
      {publiee ? 'Publiée' : 'Brouillon'}
    </span>
  );
}

/** Liste des news (réelles, via l'API) avec détail en feuille et, pour ADMIN / MARKETING, l'administration. */
export function NewsBoard({ data, canManage }: { data: NewsPage; canManage: boolean }) {
  const pathname = usePathname();
  const [detailId, setDetailId] = useState<string | null>(null);
  const [edition, setEdition] = useState<News | 'nouvelle' | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  // Les données viennent du serveur : le détail se retrouve par id (et se ferme si la news disparaît).
  const detail = data.items.find((n) => n.id === detailId) ?? null;
  const pages = Math.max(1, Math.ceil(data.total / data.pageSize));
  const lien = (p: number) => `${pathname}?page=${p}`;

  const basculer = (n: News) => {
    setErreur(null);
    startTransition(async () => {
      const r = await setNewsPubliee(n.id, !n.publiee);
      if (r.error) setErreur(r.error);
    });
  };

  const supprimer = (n: News) => {
    if (!window.confirm(`Supprimer la news « ${n.titre} » ? Cette action est définitive.`)) return;
    setErreur(null);
    startTransition(async () => {
      const r = await deleteNews(n.id);
      if (r.error) setErreur(r.error);
      else setDetailId(null);
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <BannierePage titre="Les News" icone={Newspaper} />
      <div className="flex flex-wrap items-center justify-end gap-3">
        {canManage ? (
          <button type="button" onClick={() => setEdition('nouvelle')} className={btnPrimary}>
            <Plus size={15} aria-hidden /> Nouvelle news
          </button>
        ) : null}
      </div>

      {erreur ? (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{erreur}</p>
      ) : null}

      {data.items.length === 0 ? (
        <p className="rounded-2xl bg-white p-6 text-sm text-neutral-500 shadow-card">Aucune news pour le moment.</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl bg-white shadow-card dark:bg-navy-900">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-neutral-100 text-left text-xs font-medium text-neutral-500 dark:border-navy-700">
                <th scope="col" className="px-4 py-3">Photo</th>
                <th scope="col" className="px-4 py-3">Titre</th>
                <th scope="col" className="px-4 py-3">Créé par</th>
                <th scope="col" className="px-4 py-3">Date de création</th>
                {canManage ? <th scope="col" className="px-4 py-3">Publié</th> : null}
                {canManage ? <th scope="col" className="px-4 py-3 text-right">Actions</th> : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-navy-700">
              {data.items.map((n) => (
                <tr key={n.id} className="transition hover:bg-neutral-50 dark:hover:bg-navy-800">
                  <td className="px-4 py-2.5"><Thumb news={n} /></td>
                  <td className="px-4 py-2.5">
                    <button type="button" onClick={() => setDetailId(n.id)} className={`text-left font-semibold hover:underline ${focus}`}>
                      {n.titre}
                    </button>
                  </td>
                  <td className="px-4 py-2.5 text-neutral-500">{n.auteur.displayName}</td>
                  <td className="whitespace-nowrap px-4 py-2.5 text-neutral-500">{DATE_FMT.format(new Date(n.createdAt))}</td>
                  {canManage ? <td className="px-4 py-2.5"><Pastille publiee={n.publiee} /></td> : null}
                  {canManage ? (
                    <td className="px-4 py-2.5">
                      <span className="flex justify-end gap-1.5">
                        <button type="button" onClick={() => setEdition(n)} className={btnIcone} title="Modifier" aria-label={`Modifier « ${n.titre} »`}>
                          <Pencil size={14} aria-hidden />
                        </button>
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => basculer(n)}
                          className={btnIcone}
                          title={n.publiee ? 'Dépublier' : 'Publier'}
                          aria-label={`${n.publiee ? 'Dépublier' : 'Publier'} « ${n.titre} »`}
                        >
                          {n.publiee ? <EyeOff size={14} aria-hidden /> : <Eye size={14} aria-hidden />}
                        </button>
                        <button type="button" disabled={pending} onClick={() => supprimer(n)} className={`${btnIcone} text-red-600`} title="Supprimer" aria-label={`Supprimer « ${n.titre} »`}>
                          <Trash2 size={14} aria-hidden />
                        </button>
                      </span>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {pages > 1 ? (
        <nav aria-label="Pagination des news" className="flex items-center justify-between text-sm text-neutral-500">
          <span>{data.total} news · page {data.page}/{pages}</span>
          <span className="flex gap-2">
            {data.page > 1 ? <Link href={lien(data.page - 1)} className={btnGhost}>Précédent</Link> : null}
            {data.page < pages ? <Link href={lien(data.page + 1)} className={btnGhost}>Suivant</Link> : null}
          </span>
        </nav>
      ) : null}

      {detail ? (
        <Feuille titre={detail.titre} onClose={() => setDetailId(null)}>
          <div className="flex flex-wrap items-center gap-3 text-xs text-neutral-500">
            <span className="inline-flex items-center gap-1"><User size={12} aria-hidden />{detail.auteur.displayName}</span>
            <span className="inline-flex items-center gap-1"><CalendarDays size={12} aria-hidden />{dateNews(detail)}</span>
            {canManage ? <Pastille publiee={detail.publiee} /> : null}
          </div>
          {srcImage(detail) ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={srcImage(detail) ?? ''} alt={`Illustration : ${detail.titre}`} referrerPolicy="no-referrer" className="mt-3 max-h-72 w-full rounded-xl object-cover" />
          ) : null}
          <LienPdf news={detail} />
          {/* Texte brut : rendu comme texte (jamais en HTML), retours à la ligne conservés. */}
          <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed">{detail.contenu}</p>
          {canManage ? (
            <div className="mt-5 flex flex-wrap gap-2 border-t border-neutral-100 pt-3 dark:border-navy-700">
              <button type="button" onClick={() => { setEdition(detail); setDetailId(null); }} className={btnGhost}>
                <Pencil size={14} aria-hidden /> Modifier
              </button>
              <button type="button" disabled={pending} onClick={() => basculer(detail)} className={btnGhost}>
                {detail.publiee ? <EyeOff size={14} aria-hidden /> : <Eye size={14} aria-hidden />}
                {detail.publiee ? 'Dépublier' : 'Publier'}
              </button>
              <button type="button" disabled={pending} onClick={() => supprimer(detail)} className={`${btnGhost} text-red-600`}>
                <Trash2 size={14} aria-hidden /> Supprimer
              </button>
            </div>
          ) : null}
        </Feuille>
      ) : null}

      {edition ? (
        <Formulaire news={edition === 'nouvelle' ? null : edition} onClose={() => setEdition(null)} />
      ) : null}
    </div>
  );
}

/** Fenêtre modale accessible (rôle dialog, Échap, fond cliquable). */
function Feuille({ titre, onClose, children }: { titre: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-4 pt-12 sm:pt-16" role="dialog" aria-modal="true" aria-label={titre}>
      <button type="button" className="fixed inset-0 bg-black/40" aria-label="Fermer" onClick={onClose} tabIndex={-1} />
      <div className="relative w-full max-w-2xl rounded-2xl bg-white p-5 shadow-xl dark:bg-navy-900">
        <div className="mb-3 flex items-start justify-between gap-3">
          <h2 className="text-lg font-bold">{titre}</h2>
          <button type="button" onClick={onClose} className={`rounded-lg p-1 text-neutral-400 hover:text-neutral-600 ${focus}`} aria-label="Fermer">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Création / modification d'une news (Server Action `saveNews`). */
function Formulaire({ news, onClose }: { news: News | null; onClose: () => void }) {
  const [state, action, pending] = useActionState(saveNews, INITIAL);

  useEffect(() => {
    if (state.ok) onClose();
  }, [state, onClose]);

  // News déjà créée par un envoi précédent dont le fichier a échoué : on la modifie au lieu d'en créer une autre.
  const id = news?.id ?? state.newsId;
  const v = state.valeurs;
  const fichierActuel = news?.fichier ?? null;

  return (
    <Feuille titre={id ? 'Modifier la news' : 'Nouvelle news'} onClose={onClose}>
      <form action={action} className="flex flex-col gap-3">
        {id ? <input type="hidden" name="id" value={id} /> : null}
        <label className="flex flex-col gap-1 text-xs font-medium text-neutral-500">
          Titre
          <input name="titre" required maxLength={200} defaultValue={v?.titre ?? news?.titre ?? ''} className={field} />
        </label>
        <label className="flex flex-col gap-1 text-xs font-medium text-neutral-500">
          Contenu (texte brut)
          <textarea name="contenu" required maxLength={20000} rows={8} defaultValue={v?.contenu ?? news?.contenu ?? ''} className={field} />
        </label>
        <div className="flex flex-col gap-1.5">
          <label className="flex flex-col gap-1 text-xs font-medium text-neutral-500">
            Photo ou PDF (10 Mo max)
            <input
              type="file"
              name="fichier"
              accept={ACCEPT_FICHIER_NEWS}
              className={`${field} file:mr-3 file:rounded-md file:border-0 file:bg-brand/10 file:px-3 file:py-1 file:text-sm file:font-medium file:text-brand dark:file:text-accent`}
            />
          </label>
          {fichierActuel ? (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="retirerFichier" className="h-4 w-4 accent-brand" />
              <span>
                Retirer le fichier actuel : {fichierActuel.nom} ({tailleLisible(fichierActuel.taille)})
              </span>
            </label>
          ) : null}
        </div>
        <label className="flex flex-col gap-1 text-xs font-medium text-neutral-500">
          Ou image par adresse (https, ou chemin commençant par « / »)
          <input name="imageUrl" maxLength={500} defaultValue={v?.imageUrl ?? news?.imageUrl ?? ''} placeholder="https://…" className={field} />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="publiee" defaultChecked={v?.publiee ?? news?.publiee ?? false} className="h-4 w-4 accent-brand" />
          Publiée (visible par tous les utilisateurs)
        </label>
        {state.error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p> : null}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className={btnGhost}>Annuler</button>
          <button type="submit" disabled={pending} className={btnPrimary}>
            {pending ? 'Enregistrement…' : 'Enregistrer'}
          </button>
        </div>
      </form>
    </Feuille>
  );
}
