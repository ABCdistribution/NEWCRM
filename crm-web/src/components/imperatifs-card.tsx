'use client';

import { startTransition, useActionState, useEffect, useState } from 'react';
import { Pencil, TriangleAlert, X } from 'lucide-react';
import type { Imperatifs } from '@/lib/api';
import { saveImperatifs, type NoteFormState } from '@/lib/client-actions';

const JOURS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];

const OUI_NON = [
  { cle: 'avantOuverture', libelle: 'Passage avant ouverture' },
  { cle: 'chaussuresSecurite', libelle: 'Chaussures de sécurité' },
  { cle: 'carteIdentite', libelle: "Carte d'identité" },
  { cle: 'attestation', libelle: 'Attestation demandée' },
  { cle: 'flasher', libelle: 'Flasher' },
  { cle: 'edi', libelle: 'EDI' },
] as const;

const LIVRAISON = { direct: 'Direct', base: 'Base' } as const;

const DATE_FMT = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: '2-digit', month: 'short', year: 'numeric' });
const INITIAL: NoteFormState = { error: null, ok: false };
const selectCls =
  'rounded-lg border border-neutral-200 bg-white px-2 py-1 text-sm outline-none focus:border-brand dark:border-navy-700 dark:bg-navy-950';

const valeur = (v: boolean | null | undefined) => (v === true ? 'oui' : v === false ? 'non' : '');

function Formulaire({ clientId, imperatifs, onClose }: { clientId: string; imperatifs: Imperatifs | null; onClose: () => void }) {
  const [state, action, pending] = useActionState(saveImperatifs, INITIAL);

  useEffect(() => {
    if (state.ok) onClose();
  }, [state.ok, onClose]);

  return (
    <form
      // Envoi manuel : avec `action=`, React réinitialise le formulaire même en cas d'erreur (saisie perdue).
      onSubmit={(e) => {
        e.preventDefault();
        const donnees = new FormData(e.currentTarget);
        startTransition(() => action(donnees));
      }}
      className="flex flex-col gap-3 px-4 py-4 text-sm">
      <input type="hidden" name="clientId" value={clientId} />
      <fieldset>
        <legend className="mb-1.5 font-semibold">Jours autorisés</legend>
        <div className="flex flex-wrap gap-3">
          {JOURS.map((j, i) => (
            <label key={j} className="inline-flex items-center gap-1">
              <input type="checkbox" name="jours" value={i + 1} defaultChecked={imperatifs?.joursAutorises.includes(i + 1)} />
              {j}
            </label>
          ))}
        </div>
      </fieldset>
      {OUI_NON.map(({ cle, libelle }) => (
        <label key={cle} className="flex items-center justify-between gap-3">
          {libelle}
          <select name={cle} defaultValue={valeur(imperatifs?.[cle])} className={selectCls}>
            <option value="">—</option>
            <option value="oui">Oui</option>
            <option value="non">Non</option>
          </select>
        </label>
      ))}
      <label className="flex items-center justify-between gap-3">
        Livraison
        <select name="livraison" defaultValue={imperatifs?.livraison ?? ''} className={selectCls}>
          <option value="">—</option>
          <option value="direct">Direct</option>
          <option value="base">Base</option>
        </select>
      </label>
      {state.error ? <p role="alert" className="text-xs text-red-700">{state.error}</p> : null}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className="rounded-lg px-3 py-1.5 text-xs text-neutral-500 hover:bg-neutral-100 dark:hover:bg-navy-800">
          Annuler
        </button>
        <button type="submit" disabled={pending} className="rounded-xl bg-brand px-3 py-1.5 text-xs font-medium text-white hover:bg-brand/90 disabled:opacity-50 dark:bg-accent dark:text-brand">
          {pending ? 'Enregistrement…' : 'Enregistrer'}
        </button>
      </div>
    </form>
  );
}

/** Impératifs du magasin : lecture, et saisie pour les rôles qui éditent la fiche (l'API reste juge). */
export function ImperatifsCard({ clientId, imperatifs, peutEditer }: { clientId: string; imperatifs: Imperatifs | null; peutEditer: boolean }) {
  const [edition, setEdition] = useState(false);
  const jours = imperatifs?.joursAutorises.map((j) => JOURS[j - 1]).join(', ');
  const lignes: [string, string][] = [
    ['Jours autorisés', jours || '—'],
    ...OUI_NON.map(({ cle, libelle }): [string, string] => [libelle, valeur(imperatifs?.[cle]).replace('oui', 'Oui').replace('non', 'Non') || '—']),
    ['Livraison', imperatifs?.livraison ? LIVRAISON[imperatifs.livraison] : '—'],
  ];

  return (
    <section className="rounded-[10px] bg-white shadow-card" aria-label="Impératifs du magasin">
      <h2 className="flex items-center gap-2 border-b border-neutral-100 px-4 py-3 font-semibold dark:border-navy-700">
        <TriangleAlert size={17} className="text-brand dark:text-accent" aria-hidden />
        Impératifs du magasin
        {peutEditer ? (
          <button
            type="button"
            onClick={() => setEdition((v) => !v)}
            className="ml-auto inline-flex items-center gap-1 rounded-lg border border-neutral-200 px-2.5 py-1 text-xs font-medium text-neutral-600 hover:border-brand hover:text-brand focus-visible:outline-2 focus-visible:outline-brand dark:border-navy-700 dark:text-neutral-300"
          >
            {edition ? <X size={13} /> : <Pencil size={13} />}
            {edition ? 'Fermer' : 'Modifier'}
          </button>
        ) : null}
      </h2>
      {edition ? (
        <Formulaire clientId={clientId} imperatifs={imperatifs} onClose={() => setEdition(false)} />
      ) : (
        <>
          <dl className="flex flex-col gap-1.5 px-4 py-3 text-sm">
            {lignes.map(([libelle, v]) => (
              <div key={libelle} className="flex justify-between gap-3">
                <dt className="text-neutral-500">{libelle}</dt>
                <dd className={v === '—' ? 'text-neutral-400' : 'font-semibold'}>{v}</dd>
              </div>
            ))}
          </dl>
          {imperatifs ? (
            <p className="border-t border-neutral-100 px-4 py-2 text-xs text-neutral-400 dark:border-navy-700">
              {imperatifs.majPar ? `Mis à jour par ${imperatifs.majPar} le ${DATE_FMT.format(new Date(imperatifs.updatedAt))}` : "Repris de l'ancien CRM"}
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}
