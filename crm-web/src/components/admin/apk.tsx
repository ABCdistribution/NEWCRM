import { Download, Smartphone } from 'lucide-react';
import { getAdminApk, getAdminApkVersions } from '@/lib/api';
import { formaterDateApk, formaterTailleMo, nomApkValide } from '@/lib/apk';
import { VERSIONS_APK } from '@/lib/versions-apk';

const LIEN_TELECHARGER =
  'inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white transition hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand';

/** Onglet « Application mobile » : état de l'APK de crm-app déposé sur le serveur. */
export async function AdminApkOnglet() {
  const [apk, versions] = await Promise.all([getAdminApk(), getAdminApkVersions()]);

  const actuelle = VERSIONS_APK.find((v) => v.tag === apk?.version);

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
            Aucun APK n&apos;a encore été déposé sur le serveur.
          </p>
        ) : (
          <>
            <dl className="mt-4 grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
              <Ligne titre="Version" valeur={apk.nom?.replace(/\.apk$/i, '') || apk.version || '—'} />
              {apk.construitLe ? (
                <Ligne titre="Construit le" valeur={formaterDateApk(apk.construitLe)} />
              ) : (
                <Ligne titre="Modifié le" valeur={formaterDateApk(apk.modifieLe)} />
              )}
              <Ligne titre="Taille" valeur={formaterTailleMo(apk.tailleOctets)} />
            </dl>
            {actuelle && (
              <div className="mt-5 text-sm">
                <h3 className="text-xs font-medium uppercase tracking-wide text-neutral-500">Nouveautés de cette version</h3>
                <Nouveautes liste={actuelle.nouveautes} />
              </div>
            )}
            <div className="mt-5">
              {/* Lien ordinaire (pas next/link) : c'est un téléchargement, relayé par un Route Handler. */}
              <a href="/admin/apk" download={apk.nom} className={LIEN_TELECHARGER}>
                <Download size={18} aria-hidden />
                Télécharger l&apos;APK
              </a>
            </div>
          </>
        )}
      </section>

      {versions.length > 0 && (
        <section aria-labelledby="apk-versions-titre" className="rounded-2xl bg-white p-5 shadow-card">
          <h2 id="apk-versions-titre" className="text-base font-semibold">
            Versions précédentes
          </h2>
          <p className="mt-1 text-sm text-neutral-600">Les {versions.length} dernières versions conservées sur le serveur.</p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-neutral-200 text-xs font-medium uppercase tracking-wide text-neutral-500">
                  <th scope="col" className="py-2 pr-4">Version</th>
                  <th scope="col" className="py-2 pr-4">Construit le</th>
                  <th scope="col" className="py-2 pr-4">Taille</th>
                  <th scope="col" className="py-2 text-right">
                    <span className="sr-only">Télécharger</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {versions.map((v) => (
                  <tr key={v.nom} className="border-b border-neutral-100 last:border-0">
                    <td className="py-2.5 pr-4 font-medium">{v.nom.replace(/\.apk$/i, '')}</td>
                    <td className="py-2.5 pr-4">{formaterDateApk(v.construitLe ?? v.modifieLe)}</td>
                    <td className="py-2.5 pr-4">{formaterTailleMo(v.tailleOctets)}</td>
                    <td className="py-2.5 text-right">
                      {nomApkValide(v.nom) && (
                        <a
                          href={`/admin/apk/${encodeURIComponent(v.nom)}`}
                          download={v.nom}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-brand px-3 py-1.5 text-sm font-semibold text-brand transition hover:bg-brand/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                        >
                          <Download size={16} aria-hidden />
                          Télécharger
                          <span className="sr-only"> {v.nom}</span>
                        </a>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section aria-labelledby="apk-historique-titre" className="rounded-2xl bg-white p-5 shadow-card">
        <h2 id="apk-historique-titre" className="text-base font-semibold">
          Historique des nouveautés
        </h2>
        <ul className="mt-4 flex flex-col gap-4 text-sm">
          {VERSIONS_APK.map((v) => (
            <li key={v.tag} className="border-b border-neutral-100 pb-4 last:border-0 last:pb-0">
              <p className="font-medium">
                {v.date.split('-').reverse().join('/')}
                <span className="ml-2 text-xs font-normal text-neutral-500">{v.tag}</span>
              </p>
              <Nouveautes liste={v.nouveautes} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Ligne({ titre, valeur }: { titre: string; valeur: string }) {
  return (
    <div>
      <dt className="text-xs font-medium uppercase tracking-wide text-neutral-500">{titre}</dt>
      <dd className="mt-1">{valeur}</dd>
    </div>
  );
}

function Nouveautes({ liste }: { liste: string[] }) {
  return (
    <ul className="mt-1.5 list-disc space-y-1 pl-5 text-neutral-700">
      {liste.map((n) => (
        <li key={n}>{n}</li>
      ))}
    </ul>
  );
}
