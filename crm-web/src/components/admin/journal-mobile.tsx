import Link from 'next/link';
import { getAdminJournalMobile, getAdminJournalMobileResume } from '@/lib/api';
import {
  LIBELLES_NIVEAU,
  NIVEAUX_JOURNAL,
  basculerNiveau,
  formaterContexte,
  hrefJournal,
  paramsUrlJournal,
  validerQueryJournal,
  type JournalRow,
  type NiveauJournal,
} from '@/lib/journal-mobile';
import { formaterDateComplete, formaterRelatif, tronquerMessage } from '@/lib/appareils';
import { Pagination } from '@/components/pagination';
import { ROLE_LABELS } from '@/components/badges';

const FOCUS = 'outline-none focus-visible:ring-2 focus-visible:ring-brand/40';
const CHAMP =
  'rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/30';

// Couleurs sémantiques de statut (gravité), seules couleurs en dur autorisées.
const TON_NIVEAU: Record<NiveauJournal, string> = {
  INFO: 'bg-neutral-100 text-neutral-700',
  AVERTISSEMENT: 'bg-amber-50 text-amber-700',
  ERREUR: 'bg-red-50 text-red-700',
  PLANTAGE: 'bg-red-700 text-white',
};

function PastilleNiveau({ niveau }: { niveau: NiveauJournal }) {
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${TON_NIVEAU[niveau] ?? TON_NIVEAU.INFO}`}>
      {LIBELLES_NIVEAU[niveau] ?? niveau}
    </span>
  );
}

function Ligne({ e }: { e: JournalRow }) {
  return (
    <tr className="align-top hover:bg-neutral-50">
      <td className="px-3 py-2.5 whitespace-nowrap">
        <p>{formaterRelatif(e.survenuLe)}</p>
        <p className="text-xs text-neutral-400">{formaterDateComplete(e.survenuLe)}</p>
      </td>
      <td className="px-3 py-2.5">
        <p className="font-medium">{e.displayName ?? 'Inconnu'}</p>
        {e.role ? <p className="text-xs text-neutral-400">{ROLE_LABELS[e.role] ?? e.role}</p> : null}
      </td>
      <td className="px-3 py-2.5">
        <p className="font-mono text-xs">{e.versionApp ?? '—'}</p>
        <p className="max-w-[10rem] truncate font-mono text-xs text-neutral-400" title={e.idAppareil ?? undefined}>
          {e.idAppareil ?? '—'}
        </p>
      </td>
      <td className="px-3 py-2.5">
        <PastilleNiveau niveau={e.niveau} />
      </td>
      <td className="px-3 py-2.5 font-mono text-xs">{e.type}</td>
      <td className="px-3 py-2.5">
        <details className="max-w-md">
          <summary className={`cursor-pointer break-words rounded ${FOCUS}`}>{tronquerMessage(e.message, 100)}</summary>
          <div className="mt-2 space-y-2 rounded-lg bg-neutral-50 p-3">
            <p className="whitespace-pre-wrap break-words text-sm">{e.message}</p>
            <p className="text-xs font-medium text-neutral-500">Contexte</p>
            <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words rounded bg-white p-2 text-xs">
              {formaterContexte(e.contexte)}
            </pre>
            <p className="text-xs text-neutral-400">Reçu {formaterDateComplete(e.recuLe)}</p>
          </div>
        </details>
      </td>
    </tr>
  );
}

function CarteResume({ libelle, valeur, detail }: { libelle: string; valeur: React.ReactNode; detail?: string }) {
  return (
    <div className="rounded-xl border border-neutral-100 bg-white px-4 py-3 shadow-card">
      <p className="text-2xl font-bold tabular-nums text-neutral-900">{valeur}</p>
      <p className="mt-0.5 text-sm text-neutral-600">{libelle}</p>
      {detail ? <p className="mt-1 break-words text-xs text-neutral-400">{detail}</p> : null}
    </div>
  );
}

/** Vue « Journal » de l'onglet Mobile : erreurs et événements remontés par les applis. */
export async function AdminJournalMobile({ brut }: { brut: Record<string, string | undefined> }) {
  const query = validerQueryJournal(brut);
  const [resume, data] = await Promise.all([getAdminJournalMobileResume(), getAdminJournalMobile(query)]);

  if (!data) {
    return (
      <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
        Impossible de charger le journal. L&apos;API est-elle démarrée ?
      </p>
    );
  }

  const filtres = {
    userId: query.userId, niveau: query.niveau, type: query.type, idAppareil: query.idAppareil,
    depuis: query.depuis, jusqua: query.jusqua, q: query.q,
  };
  const actifs = new Set((query.niveau ?? '').split(',').filter(Boolean));
  const filtreActif = Object.values(filtres).some(Boolean);
  const plantage = resume?.dernierPlantage ?? null;

  return (
    <div className="flex flex-col gap-4">
      {resume ? (
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <CarteResume libelle="Plantages (24 h)" valeur={resume.parNiveau.PLANTAGE} />
          <CarteResume libelle="Erreurs (24 h)" valeur={resume.parNiveau.ERREUR} />
          <CarteResume libelle="Personnes touchées (24 h)" valeur={resume.utilisateursEnErreur24h} />
          <CarteResume
            libelle="Dernier plantage"
            valeur={plantage ? formaterRelatif(plantage.survenuLe) : 'Aucun'}
            detail={plantage ? `${plantage.displayName ?? 'Inconnu'} — ${tronquerMessage(plantage.message, 80)}` : undefined}
          />
        </div>
      ) : (
        <p className="text-sm text-neutral-500">Résumé indisponible.</p>
      )}

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filtrer par niveau">
        {NIVEAUX_JOURNAL.map((n) => {
          const on = actifs.has(n);
          return (
            <Link
              key={n}
              href={hrefJournal({ ...filtres, niveau: basculerNiveau(query.niveau, n) })}
              aria-pressed={on}
              className={`rounded-full border px-3 py-1 text-sm transition ${FOCUS} ${
                on ? 'border-brand bg-brand/10 font-medium' : 'border-neutral-300 bg-white hover:bg-neutral-50'
              }`}
            >
              {LIBELLES_NIVEAU[n]}
            </Link>
          );
        })}
      </div>

      <form method="get" action="/admin" className="flex flex-wrap items-end gap-3">
        {Object.entries(paramsUrlJournal({ niveau: query.niveau, userId: query.userId, idAppareil: query.idAppareil })).map(
          ([k, v]) => (
            <input key={k} type="hidden" name={k} value={v} />
          ),
        )}
        <label className="flex flex-col gap-1 text-xs text-neutral-500">
          Recherche dans le message
          <input name="q" type="search" defaultValue={query.q ?? ''} maxLength={100} className={`${CHAMP} w-56`} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-neutral-500">
          Type
          <input name="type" defaultValue={query.type ?? ''} maxLength={60} placeholder="ex. sync.echec" className={`${CHAMP} w-44`} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-neutral-500">
          Du
          <input name="depuis" type="date" defaultValue={query.depuis ?? ''} className={CHAMP} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-neutral-500">
          Au
          <input name="jusqua" type="date" defaultValue={query.jusqua ?? ''} className={CHAMP} />
        </label>
        <button
          type="submit"
          className={`rounded-xl bg-brand px-3 py-2 text-sm font-medium text-white transition hover:bg-brand/90 ${FOCUS}`}
        >
          Filtrer
        </button>
        {filtreActif ? (
          <Link href={hrefJournal()} className={`rounded px-2 py-2 text-sm text-neutral-600 underline ${FOCUS}`}>
            Réinitialiser
          </Link>
        ) : null}
      </form>

      {query.userId || query.idAppareil ? (
        <p className="text-sm text-neutral-600">
          Filtré sur {query.userId ? 'une personne' : ''}
          {query.userId && query.idAppareil ? ' et ' : ''}
          {query.idAppareil ? 'un appareil' : ''}.{' '}
          <Link
            href={hrefJournal({ ...filtres, userId: undefined, idAppareil: undefined })}
            className={`underline ${FOCUS}`}
          >
            Voir tout le monde
          </Link>
        </p>
      ) : null}

      <div className="overflow-x-auto rounded-xl bg-white shadow-card">
        <table className="w-full text-sm">
          <caption className="sr-only">Journal des applications mobiles</caption>
          <thead className="bg-neutral-50 text-left text-neutral-500">
            <tr>
              <th scope="col" className="px-3 py-2.5 font-medium">Heure (téléphone)</th>
              <th scope="col" className="px-3 py-2.5 font-medium">Personne</th>
              <th scope="col" className="px-3 py-2.5 font-medium">Appareil / version</th>
              <th scope="col" className="px-3 py-2.5 font-medium">Niveau</th>
              <th scope="col" className="px-3 py-2.5 font-medium">Type</th>
              <th scope="col" className="px-3 py-2.5 font-medium">Message</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {data.data.map((e) => (
              <Ligne key={e.id} e={e} />
            ))}
            {data.data.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-neutral-400">
                  Aucune entrée ne correspond à ces filtres.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
      <Pagination total={data.total} page={data.page} limit={data.limit} unite="entrée" params={paramsUrlJournal(filtres)} />
    </div>
  );
}
