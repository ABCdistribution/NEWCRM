'use client';

import { useRef, useState, useTransition } from 'react';
import { CalendarClock, Pencil, X } from 'lucide-react';
import { setPeriodicite } from '@/lib/client-actions';

export type PeriodiciteRef = { id: string; code: number | null; libelle: string };

/**
 * Périodicité de visite du magasin. `peutEditer` (rôles de EDITEURS_CLIENT, calculé par la page) masque le
 * bouton de modification ; l'API et la Server Action restent juges.
 */
export function PeriodiciteCard({
  clientId,
  actuelle,
  referentiel,
  peutEditer,
  integre = false,
}: {
  clientId: string;
  actuelle: PeriodiciteRef | null;
  referentiel: PeriodiciteRef[];
  peutEditer: boolean;
  /** Rendu sans cadre ni titre de carte, à l'intérieur de la carte « Suivi commercial ». */
  integre?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [pending, startTransition] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  const submit = (formData: FormData) => {
    startTransition(async () => {
      const { error } = await setPeriodicite(formData);
      setErreur(error);
      if (!error) setEditing(false);
    });
  };

  if (integre) {
    return (
      <div className="flex items-start gap-3">
        <CalendarClock size={17} className="mt-0.5 shrink-0 text-neutral-500" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-xs text-neutral-500">Périodicité de visite</p>
          {peutEditer && editing ? (
            <form ref={formRef} action={submit} className="mt-1 flex flex-wrap items-center gap-2">
              <input type="hidden" name="clientId" value={clientId} />
              <select
                name="periodiciteId"
                aria-label="Périodicité de visite"
                defaultValue={actuelle?.id ?? ''}
                className="w-full rounded-lg border border-neutral-200 bg-white px-2.5 py-1.5 text-sm outline-none transition focus:border-brand focus-visible:ring-2 focus-visible:ring-brand/30 dark:border-navy-700 dark:bg-navy-950"
              >
                <option value="">Aucune périodicité</option>
                {referentiel.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.libelle}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={pending}
                className="shrink-0 rounded-xl bg-brand px-3 py-1.5 text-xs font-medium text-white transition hover:bg-brand/90 dark:bg-accent dark:text-brand dark:hover:bg-accent/80 disabled:opacity-50"
              >
                {pending ? '…' : 'Enregistrer'}
              </button>
              {erreur ? (
                <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                  {erreur}
                </p>
              ) : null}
            </form>
          ) : (
            <p className={`text-sm ${actuelle ? 'font-semibold' : 'text-neutral-400'}`}>
              {actuelle ? actuelle.libelle : 'Aucune périodicité définie'}
            </p>
          )}
        </div>
        {peutEditer ? (
          <button
            type="button"
            onClick={() => setEditing((v) => !v)}
            aria-label={editing ? 'Fermer la modification de la périodicité' : 'Modifier la périodicité de visite'}
            className="shrink-0 rounded-lg p-1.5 text-neutral-500 transition hover:bg-neutral-100 hover:text-brand focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand dark:hover:bg-navy-800 dark:focus-visible:outline-accent"
          >
            {editing ? <X size={16} aria-hidden /> : <Pencil size={16} aria-hidden />}
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <div className={integre ? '' : 'rounded-[10px] bg-white shadow-card'}>
      <h2
        className={
          integre
            ? 'flex items-center gap-2 text-sm font-semibold'
            : 'flex items-center gap-2 border-b border-neutral-100 px-4 py-3 font-semibold dark:border-navy-700'
        }
      >
        <CalendarClock size={17} className="text-brand" />
        Périodicité de visite
        {peutEditer ? (
          <button
            type="button"
            onClick={() => setEditing((v) => !v)}
            className="ml-auto inline-flex items-center gap-1 rounded-lg border border-neutral-200 px-2.5 py-1 text-xs font-medium text-neutral-600 transition hover:border-brand hover:text-brand focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand dark:border-navy-700 dark:text-neutral-300 dark:focus-visible:outline-accent"
          >
            {editing ? <X size={13} /> : <Pencil size={13} />}
            {editing ? 'Fermer' : 'Modifier'}
          </button>
        ) : null}
      </h2>

      <div className={integre ? 'mt-2' : 'px-4 py-4'}>
        {peutEditer && editing ? (
          <form ref={formRef} action={submit} className="flex flex-wrap items-center gap-2">
            <input type="hidden" name="clientId" value={clientId} />
            <select
              name="periodiciteId"
              aria-label="Périodicité de visite"
              defaultValue={actuelle?.id ?? ''}
              className="w-full rounded-lg border border-neutral-200 bg-white px-2.5 py-1.5 text-sm outline-none transition focus:border-brand focus-visible:ring-2 focus-visible:ring-brand/30 dark:border-navy-700 dark:bg-navy-950"
            >
              <option value="">Aucune périodicité</option>
              {referentiel.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.libelle}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={pending}
              className="shrink-0 rounded-xl bg-brand px-3 py-1.5 text-xs font-medium text-white transition hover:bg-brand/90 dark:bg-accent dark:text-brand dark:hover:bg-accent/80 disabled:opacity-50"
            >
              {pending ? '…' : 'Enregistrer'}
            </button>
            {erreur ? (
              <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                {erreur}
              </p>
            ) : null}
          </form>
        ) : actuelle ? (
          <p className="text-sm font-medium">{actuelle.libelle}</p>
        ) : (
          <p className="text-sm text-neutral-400">Aucune périodicité définie.</p>
        )}
      </div>
    </div>
  );
}
