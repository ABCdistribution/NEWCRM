'use client';

import { useId, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Camera, AlertTriangle } from 'lucide-react';
import { signerProspect, uploadPieceJointe, type CommercialAssignable } from '@/lib/prospect-actions';

const TAILLE_MAX = 10 * 1024 * 1024;

/**
 * Signature d'un prospect gagné : choix du commercial rattaché au client (obligatoire) et photo du contrat
 * (obligatoire, vérifiée par l'API). Réservé à ADMIN, DR et CS (la page n'affiche le bloc qu'à eux).
 */
export function ProspectSignature({
  prospectId,
  commerciaux,
  commerciauxIndisponibles,
  photoContrat,
}: {
  prospectId: string;
  commerciaux: CommercialAssignable[];
  commerciauxIndisponibles: boolean;
  photoContrat: boolean;
}) {
  const router = useRouter();
  const selectId = useId();
  const fichierRef = useRef<HTMLInputElement>(null);
  const [commercialId, setCommercialId] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const deposer = (fichier: File) => {
    if (fichier.size > TAILLE_MAX) {
      setErreur('Fichier trop volumineux (10 Mo maximum).');
      if (fichierRef.current) fichierRef.current.value = '';
      return;
    }
    const fd = new FormData();
    fd.set('fichier', fichier);
    setErreur(null);
    startTransition(async () => {
      try {
        const r = await uploadPieceJointe(prospectId, fd);
        setErreur(r.error);
        if (!r.error) router.refresh();
      } catch {
        setErreur('Envoi impossible : fichier trop volumineux, connexion interrompue ou session expirée.');
      }
      if (fichierRef.current) fichierRef.current.value = '';
    });
  };

  const signer = () => {
    setErreur(null);
    startTransition(async () => {
      try {
        const r = await signerProspect(prospectId, commercialId);
        if (r.error) {
          setErreur(r.error);
          return;
        }
        router.push(r.clientId ? `/clients/${r.clientId}` : `/prospects/${prospectId}`);
        router.refresh();
      } catch {
        setErreur('Passage en gagné impossible (session expirée ou API injoignable).');
      }
    });
  };

  const aucunCommercial = !commerciauxIndisponibles && commerciaux.length === 0;

  return (
    <section aria-labelledby={`${selectId}-titre`} className="rounded-2xl bg-white p-5 shadow-card">
      <h2 id={`${selectId}-titre`} className="flex items-center gap-2 font-semibold">
        <CheckCircle2 size={17} className="text-emerald-700" aria-hidden /> Signature du client
      </h2>
      <p className="mt-1 text-sm text-neutral-500">
        Choisissez le commercial rattaché au nouveau client et joignez la photo du contrat signé.
      </p>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={selectId} className="text-sm font-medium">
            Commercial <span className="text-red-700" aria-hidden>*</span>
          </label>
          <select
            id={selectId}
            value={commercialId}
            onChange={(e) => setCommercialId(e.target.value)}
            required
            disabled={pending || commerciaux.length === 0}
            className="rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-50"
          >
            <option value="">Sélectionner un commercial…</option>
            {commerciaux.map((c) => (
              <option key={c.id} value={c.id}>
                {c.displayName}
                {c.idRepr ? ` (${c.idRepr})` : ''}
              </option>
            ))}
          </select>
          {commerciauxIndisponibles ? (
            <p role="alert" className="text-xs text-red-700">
              La liste des commerciaux n&apos;a pas pu être chargée. Rechargez la page.
            </p>
          ) : aucunCommercial ? (
            <p className="text-xs text-amber-800">
              Aucun commercial disponible : il faut un commercial actif de votre périmètre ayant un code
              représentant. Contactez un administrateur pour en renseigner un.
            </p>
          ) : null}
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium">
            Photo du contrat <span className="text-red-700" aria-hidden>*</span>
          </span>
          {photoContrat ? (
            <p className="inline-flex items-center gap-1.5 text-sm text-emerald-800">
              <CheckCircle2 size={15} aria-hidden /> Photo du contrat présente dans les pièces jointes.
            </p>
          ) : (
            <p className="inline-flex items-center gap-1.5 text-sm text-amber-800">
              <AlertTriangle size={15} aria-hidden /> Obligatoire : aucune photo jointe pour le moment.
            </p>
          )}
          <input
            ref={fichierRef}
            type="file"
            accept="image/*"
            capture="environment"
            aria-label="Photo du contrat signé"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) deposer(f);
            }}
          />
          <button
            type="button"
            disabled={pending}
            onClick={() => fichierRef.current?.click()}
            className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-dashed border-neutral-300 px-3 py-1.5 text-xs font-medium text-neutral-600 transition hover:border-brand hover:text-brand focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-40"
          >
            <Camera size={13} aria-hidden /> {photoContrat ? 'Ajouter une autre photo' : 'Ajouter la photo du contrat'}
          </button>
        </div>
      </div>

      {erreur ? (
        <p role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {erreur}
        </p>
      ) : null}

      <div className="mt-4">
        <button
          type="button"
          onClick={signer}
          disabled={pending || !commercialId}
          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-sm font-medium text-white transition hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <CheckCircle2 size={15} aria-hidden /> {pending ? 'Traitement…' : 'Passer en gagné'}
        </button>
      </div>
    </section>
  );
}
