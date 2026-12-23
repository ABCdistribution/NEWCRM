import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, FileText, MessageSquare, ShoppingCart, Smartphone, Store, User } from 'lucide-react';
import { getCommandeApk } from '@/lib/api';
import { ROLES_COMMANDES_VISITES, requireRole } from '@/lib/roles';
import { supprimerCommandeApkAdmin } from '@/lib/suppression-admin-actions';
import { BoutonSupprimerAdmin } from '@/components/bouton-supprimer-admin';
import { libelleStatutApk } from '@/lib/commandes-filtres';
import { ClassBadge } from '@/components/class-badge';

export const metadata = { title: 'Commande saisie sur l’appli' };

const EUR = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 2 });
const QTE = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });
const DATE_FMT = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const DATE_HEURE = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });

export default async function CommandeApkDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const acces = await requireRole(ROLES_COMMANDES_VISITES);
  if (acces.refuse) return acces.refuse;
  const { id } = await params;
  // getCommandeApk valide l'UUID (idSur → 404). Le périmètre est tranché par l'API (hors périmètre : 404).
  const commande = await getCommandeApk(id);
  if (!commande) notFound();

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <Link
            href="/commandes"
            className="mt-1 rounded-lg p-1.5 text-neutral-400 transition hover:bg-neutral-100 hover:text-neutral-700 focus-visible:outline-2 focus-visible:outline-brand dark:hover:bg-navy-800 dark:focus-visible:outline-accent"
            aria-label="Retour aux commandes"
          >
            <ArrowLeft size={18} />
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="break-all text-2xl font-bold">
                Commande{' '}
                {commande.numeroMinos !== null ? (
                  <span className="font-mono">{commande.numeroMinos}</span>
                ) : /^\d+$/.test(commande.idCommandeApk) ? (
                  <span className="font-mono">{commande.idCommandeApk}</span>
                ) : (
                  <span className="text-neutral-500">
                    {commande.statut === 'EN_ATTENTE' ? 'en attente' : '(n° Minos à venir)'}
                  </span>
                )}
              </h1>
              {commande.statut === 'EN_ATTENTE' ? (
                <span className="rounded-full bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-700 dark:text-amber-400">
                  {libelleStatutApk('EN_ATTENTE')}
                </span>
              ) : (
                <span className="rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-600">
                  {libelleStatutApk('VALIDEE')}
                </span>
              )}
              <span
                className="inline-flex items-center gap-1 rounded-full bg-brand/10 px-2.5 py-1 text-xs font-medium text-brand dark:bg-accent/10 dark:text-accent"
                title="Commande saisie sur l'application mobile"
              >
                <Smartphone size={12} />
                CRM
              </span>
            </div>
            <p className="mt-0.5 text-sm capitalize text-neutral-500">{DATE_FMT.format(new Date(commande.dateCommande))}</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <a
            href={`/commande-pdf/${encodeURIComponent(commande.id)}`}
            target="_blank"
            rel="noopener"
            className="inline-flex items-center gap-1.5 rounded-xl bg-white px-4 py-2.5 text-sm font-medium text-brand shadow-card transition hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-brand dark:text-accent"
          >
            <FileText size={16} aria-hidden="true" />
            Bon de commande (PDF)
          </a>
          {acces.me.role === 'ADMIN' ? (
            <BoutonSupprimerAdmin
              action={supprimerCommandeApkAdmin.bind(null, commande.id)}
              libelle="Supprimer"
              confirmation="Supprimer définitivement cette commande ? Si elle est déjà partie chez Minos, il faudra l'annuler côté Minos."
              retour="/commandes"
            />
          ) : null}
          <div className="rounded-xl bg-white px-4 py-2 text-right shadow-card">
            <p className="text-xs text-neutral-400">Total indicatif</p>
            <p className="text-lg font-bold dark:text-accent">{EUR.format(commande.totalIndicatif)}</p>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-2 rounded-2xl bg-white px-5 py-3.5 shadow-card">
        <div className="flex flex-wrap items-center gap-2">
          <Store size={16} className="text-brand" aria-hidden="true" />
          <Link href={`/clients/${encodeURIComponent(commande.client.id)}`} className="font-medium text-brand hover:underline dark:text-accent">
            {commande.client.enseigne}
            <span className="ml-1.5 font-mono text-xs text-neutral-400">{commande.client.codeAs400}</span>
          </Link>
          <ClassBadge value={commande.client.niveauClass} size="sm" />
          {commande.client.ville ? <span className="text-sm text-neutral-400">· {commande.client.ville}</span> : null}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm text-neutral-600 dark:text-neutral-300">
          <User size={16} className="text-brand" aria-hidden="true" />
          <span>Promoteur : {commande.promoteur.displayName}</span>
        </div>
      </div>

      {/* Suivi : intégration à l'ERP et dates. */}
      <section aria-label="Suivi de la commande" className="rounded-2xl bg-white px-5 py-4 shadow-card">
        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs text-neutral-400">Envoi à Minos</dt>
            <dd className="mt-0.5">
              {commande.numeroMinos ? (
                <span>
                  Numéro <span className="font-mono">{commande.numeroMinos}</span>
                  {commande.exporteeMinosLe ? ' · déposée' : ' · en cours de dépôt'}
                </span>
              ) : (
                <span className="text-neutral-500">Pas encore envoyée à Minos</span>
              )}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-neutral-400">Commande ERP</dt>
            <dd className="mt-0.5">
              {commande.integree && commande.numeroErp ? (
                <span>
                  Intégrée :{' '}
                  <span className="font-mono">{commande.numeroErp}</span>
                </span>
              ) : commande.statut === 'VALIDEE' ? (
                <span className="text-neutral-500">Confirmée, pas encore intégrée à l&apos;ERP</span>
              ) : (
                <span className="text-neutral-500">En attente de confirmation : pas transmise à l&apos;ERP</span>
              )}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-neutral-400">Confirmée le</dt>
            <dd className="mt-0.5">{commande.valideeLe ? DATE_HEURE.format(new Date(commande.valideeLe)) : '—'}</dd>
          </div>
          {commande.emailValidation ? (
            <div>
              <dt className="text-xs text-neutral-400">Mail de validation</dt>
              <dd className="mt-0.5 break-all">
                {commande.emailValidation}
                {commande.emailEnvoyeLe ? (
                  <span className="text-neutral-400"> · envoyé le {DATE_HEURE.format(new Date(commande.emailEnvoyeLe))}</span>
                ) : null}
              </dd>
            </div>
          ) : null}
          {commande.dateLivraisonSouhaitee ? (
            <div>
              <dt className="text-xs text-neutral-400">Livraison souhaitée</dt>
              <dd className="mt-0.5">{commande.dateLivraisonSouhaitee.split('-').reverse().join('/')}</dd>
            </div>
          ) : null}
          {commande.nePasLivrerAvant ? (
            <div>
              <dt className="text-xs text-neutral-400">Ne pas livrer avant</dt>
              <dd className="mt-0.5">
                {commande.nePasLivrerAvant}
                {commande.motifNePasLivrerAvant ? <span className="text-neutral-500"> · {commande.motifNePasLivrerAvant}</span> : null}
              </dd>
            </div>
          ) : null}
        </dl>
      </section>

      {commande.commentaire ? (
        <section aria-label="Commentaire" className="rounded-2xl bg-white px-5 py-4 shadow-card">
          <h2 className="mb-1.5 flex items-center gap-2 text-sm font-semibold">
            <MessageSquare size={16} className="text-brand" aria-hidden="true" />
            Commentaire
          </h2>
          <p className="whitespace-pre-line text-sm text-neutral-600 dark:text-neutral-300">{commande.commentaire}</p>
        </section>
      ) : null}

      <section className="rounded-2xl bg-white shadow-card">
        <h2 className="flex items-center gap-2 border-b border-neutral-100 px-5 py-3 font-semibold dark:border-navy-700">
          <ShoppingCart size={17} className="text-brand" aria-hidden="true" />
          Lignes
          <span className="rounded-full bg-brand/10 px-2 py-0.5 text-xs font-semibold text-brand dark:bg-accent/10 dark:text-accent">
            {commande.lignes.length}
          </span>
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <caption className="sr-only">Articles de la commande</caption>
            <thead className="text-left text-xs text-neutral-400">
              <tr className="border-b border-neutral-100 dark:border-navy-700">
                <th scope="col" className="px-5 py-2 font-medium">#</th>
                <th scope="col" className="px-2 py-2 font-medium">Article</th>
                <th scope="col" className="px-2 py-2 text-right font-medium">Quantité</th>
                <th scope="col" className="px-2 py-2 text-right font-medium">Prix indicatif</th>
                <th scope="col" className="px-5 py-2 text-right font-medium">Montant</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-navy-700">
              {commande.lignes.map((l, i) => {
                const prix = l.prixIndicatif == null ? null : Number(l.prixIndicatif);
                return (
                  <tr key={`${l.article.id}-${l.ordre}-${i}`}>
                    <td className="px-5 py-2.5 font-mono text-xs text-neutral-400">{i + 1}</td>
                    <td className="px-2 py-2.5">
                      {l.article.libelle}
                      <span className="ml-1.5 font-mono text-xs text-neutral-400">{l.article.codeAs400}</span>
                    </td>
                    <td className="px-2 py-2.5 text-right text-neutral-500">{QTE.format(l.quantite)}</td>
                    <td className="px-2 py-2.5 text-right text-neutral-500">{prix == null ? '—' : EUR.format(prix)}</td>
                    <td className="px-5 py-2.5 text-right font-medium dark:text-accent">
                      {prix == null ? '—' : EUR.format(prix * l.quantite)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t border-neutral-200 dark:border-navy-700">
                <td colSpan={4} className="px-5 py-2.5 text-right text-xs font-medium uppercase tracking-wide text-neutral-400">
                  Total indicatif (non contractuel)
                </td>
                <td className="px-5 py-2.5 text-right text-base font-bold dark:text-accent">{EUR.format(commande.totalIndicatif)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>
    </div>
  );
}
