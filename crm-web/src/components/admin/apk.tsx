import { Download, Smartphone } from 'lucide-react';
import { getAdminApk } from '@/lib/api';
import { formaterDateApk, formaterTailleMo, tronquerEmpreinte } from '@/lib/apk';
import { CopierValeur } from './apk-copier';

const LIEN_TELECHARGER =
  'inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white transition hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand';

/** Onglet « Application mobile » : état de l'APK de crm-app déposé sur le serveur et mode d'emploi. */
export async function AdminApkOnglet() {
  const apk = await getAdminApk();

  return (
    <div className="flex flex-col gap-5">
      <section aria-labelledby="apk-titre" className="rounded-2xl bg-white p-5 shadow-card">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand">
            <Smartphone size={20} aria-hidden />
          </span>
          <h2 id="apk-titre" className="text-base font-semibold">
            Application mobile crm-app
          </h2>
          {apk === null ? (
            <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800">Indisponible</span>
          ) : apk.disponible ? (
            <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">APK disponible</span>
          ) : (
            <span className="rounded-full bg-neutral-100 px-2.5 py-1 text-xs font-semibold text-neutral-600">Aucun APK déposé</span>
          )}
        </div>

        {apk === null ? (
          <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            Données indisponibles — l&apos;API est-elle démarrée ?
          </p>
        ) : !apk.disponible ? (
          <p className="mt-4 text-sm text-neutral-600">
            Aucun APK n&apos;a encore été déposé sur le serveur. Lancez le workflow de construction (voir le mode d&apos;emploi
            ci-dessous) : l&apos;APK apparaîtra ici.
          </p>
        ) : (
          <>
            <dl className="mt-4 grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
              <Ligne titre="Version" valeur={apk.version || '—'} />
              <Ligne titre="Commit" valeur={apk.commit ? apk.commit.slice(0, 10) : '—'} mono />
              {apk.construitLe ? (
                <Ligne titre="Construit le" valeur={formaterDateApk(apk.construitLe)} />
              ) : (
                <Ligne titre="Modifié le" valeur={formaterDateApk(apk.modifieLe)} />
              )}
              <Ligne titre="Taille" valeur={formaterTailleMo(apk.tailleOctets)} />
              <div className="sm:col-span-2">
                <dt className="text-xs font-medium uppercase tracking-wide text-neutral-500">Empreinte SHA-256</dt>
                <dd className="mt-1 flex flex-wrap items-center gap-2">
                  <code className="rounded bg-neutral-100 px-2 py-1 font-mono text-xs" title={apk.sha256}>
                    {tronquerEmpreinte(apk.sha256)}
                  </code>
                  {apk.sha256 ? <CopierValeur valeur={apk.sha256} libelle="l'empreinte SHA-256" /> : null}
                </dd>
              </div>
            </dl>
            <div className="mt-5">
              {/* Lien ordinaire (pas next/link) : c'est un téléchargement, relayé par un Route Handler. */}
              <a href="/admin/apk" download="crm-app.apk" className={LIEN_TELECHARGER}>
                <Download size={18} aria-hidden />
                Télécharger l&apos;APK
              </a>
            </div>
          </>
        )}
      </section>

      <section aria-labelledby="apk-aide" className="rounded-2xl bg-white p-5 shadow-card">
        <h2 id="apk-aide" className="text-base font-semibold">
          Mode d&apos;emploi
        </h2>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-neutral-700">
          <li>
            Pour produire une nouvelle version, lancez le workflow « APK crm-app » sur GitHub (Actions, puis Run workflow),
            ou poussez un tag <code className="rounded bg-neutral-100 px-1 font-mono text-xs">apk-AAAAMMJJ</code> (par exemple{' '}
            <code className="rounded bg-neutral-100 px-1 font-mono text-xs">apk-20261209</code>).
          </li>
          <li>L&apos;APK apparaît sur cette page environ 15 minutes plus tard.</li>
          <li>
            Sur le téléphone Android, autorisez l&apos;installation depuis des sources inconnues pour le navigateur ou
            l&apos;application qui ouvre le fichier.
          </li>
          <li>
            Si Android signale un conflit de package (signature différente), désinstallez d&apos;abord l&apos;ancienne version de
            l&apos;application, puis installez la nouvelle.
          </li>
        </ol>
      </section>
    </div>
  );
}

function Ligne({ titre, valeur, mono }: { titre: string; valeur: string; mono?: boolean }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-neutral-500">{titre}</dt>
      <dd className={`mt-1 ${mono ? 'font-mono text-xs' : ''}`}>{valeur}</dd>
    </div>
  );
}
