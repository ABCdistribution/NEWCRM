import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, Camera, Star, Store } from 'lucide-react';
import { getVisite } from '@/lib/api';
import { requireRole, ROLES_COMMANDES_VISITES } from '@/lib/roles';
import { supprimerVisiteAdmin } from '@/lib/suppression-admin-actions';
import { BoutonSupprimerAdmin } from '@/components/bouton-supprimer-admin';
import { ClassBadge } from '@/components/class-badge';
import { etapesRealisees, heure, photosParEtape, reponseLisible } from '@/lib/visite-detail';

export const metadata = { title: 'Visite' };

const DATE_FMT = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

function Section({ titre, children }: { titre: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl bg-white shadow-card">
      <h2 className="border-b border-neutral-100 px-5 py-3 font-semibold dark:border-navy-700">{titre}</h2>
      <div className="px-5 py-3">{children}</div>
    </section>
  );
}

function Ligne({ libelle, children }: { libelle: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-neutral-100 py-2 text-sm last:border-0 dark:border-navy-700">
      <span className="text-neutral-500">{libelle}</span>
      <span className="text-right font-medium">{children}</span>
    </div>
  );
}

function Etat({ ok, oui = 'Présent', non = 'Absent' }: { ok: boolean; oui?: string; non?: string }) {
  return (
    <span className={ok ? 'text-emerald-600' : 'text-red-600'}>{ok ? oui : non}</span>
  );
}

export default async function VisiteDetail({ params }: { params: Promise<{ id: string }> }) {
  const acces = await requireRole(ROLES_COMMANDES_VISITES);
  if (acces.refuse) return acces.refuse;
  const { id } = await params;
  // getVisite valide l'UUID (idSur → 404). Le périmètre est tranché par l'API.
  const v = await getVisite(id);
  if (!v) notFound();

  const etapes = etapesRealisees(v.steps);
  const groupesPhotos = photosParEtape(v.photos);
  const nom = v.client?.enseigne ?? v.prospect?.enseigne ?? 'Visite';
  const ville = v.client?.ville ?? v.prospect?.ville ?? null;
  const absents = v.indispensables.filter((i) => !i.present);
  const aDn = v.dnAbc !== null || v.dnConcurrence !== null || v.dnGondoleHaute !== null || v.dnGondoleBasse !== null;

  return (
    <div className="flex flex-col gap-5">
      {acces.me.role === 'ADMIN' ? (
        <div className="flex justify-end">
          <BoutonSupprimerAdmin
            action={supprimerVisiteAdmin.bind(null, v.id)}
            libelle="Supprimer la visite"
            confirmation="Supprimer cette visite ? Elle disparaît des listes et des statistiques."
            retour="/visites"
          />
        </div>
      ) : null}
      <div className="flex items-start gap-3">
        <Link
          href="/visites"
          className="mt-1 rounded-lg p-1.5 text-neutral-400 transition hover:bg-neutral-100 hover:text-neutral-700 focus-visible:outline-2 focus-visible:outline-brand dark:hover:bg-navy-800 dark:focus-visible:outline-accent"
          aria-label="Retour aux visites"
        >
          <ArrowLeft size={18} />
        </Link>
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold">{nom}</h1>
            <ClassBadge value={v.client?.niveauClass} size="md" />
            {v.pem ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-600 dark:bg-amber-500/15">
                <Star size={12} /> PEM
              </span>
            ) : null}
          </div>
          <p className="mt-0.5 text-sm capitalize text-neutral-500">
            {DATE_FMT.format(new Date(v.createdAt))}
            <span className="normal-case">
              {heure(v.createdAt) ? ` · ${heure(v.createdAt)}` : ''}
              {v.promoteur ? ` · ${v.promoteur.displayName}` : ''}
              {ville ? ` · ${ville}` : ''}
            </span>
          </p>
        </div>
      </div>

      {v.client ? (
        <div className="rounded-2xl bg-white px-5 py-3.5 shadow-card">
          <div className="flex flex-wrap items-center gap-2">
            <Store size={16} className="text-brand" />
            <Link href={`/clients/${v.client.id}`} className="font-medium text-brand hover:underline dark:text-accent">
              Fiche client
              <span className="ml-1.5 font-mono text-xs text-neutral-400">{v.client.codeAs400}</span>
            </Link>
          </div>
        </div>
      ) : null}

      <Section titre="La visite">
        <Ligne libelle="Motif">{v.motif ?? '—'}</Ligne>
        <Ligne libelle="Type">{v.typeVisite === 'PEM' ? 'Visite PEM' : 'Visite commerciale'}</Ligne>
        {aDn ? (
          <>
            <Ligne libelle="DN ABC">{v.dnAbc ?? '—'}</Ligne>
            <Ligne libelle="DN concurrence">{v.dnConcurrence ?? '—'}</Ligne>
            {v.dnGondoleHaute !== null || v.dnGondoleBasse !== null ? (
              <Ligne libelle="Gondole haute / basse">
                {v.dnGondoleHaute ?? '—'} / {v.dnGondoleBasse ?? '—'}
              </Ligne>
            ) : null}
          </>
        ) : null}
        {v.pmcEtat ? <Ligne libelle="Point de contact">{v.pmcEtat}</Ligne> : null}
        {v.pmcCommentaire ? <Ligne libelle="Commentaire">{v.pmcCommentaire}</Ligne> : null}
      </Section>

      {etapes.length > 0 ? (
        <Section titre="Parcours">
          {etapes.map((e) => (
            <Ligne key={e.cle} libelle={e.libelle}>
              {heure(e.horodatage) ?? '✓'}
            </Ligne>
          ))}
        </Section>
      ) : null}

      {v.typeVisite === 'PEM' ? (
        <Section titre="Articles PEM">
          {v.articlesPem.length === 0 ? (
            <p className="py-1 text-sm text-neutral-400">Aucun article relevé.</p>
          ) : (
            v.articlesPem.map((a) => (
              <Ligne key={a.code} libelle={a.libelle}>
                <Etat ok={a.present} />
                {a.present && a.misEnAvant ? <span className="ml-2 text-xs text-brand dark:text-accent">mis en avant</span> : null}
              </Ligne>
            ))
          )}
        </Section>
      ) : (
        <Section titre="Commande liée à la visite">
          {v.commande ? (
            <Ligne libelle="Commande">
              <span className="font-mono">{v.commande.ref ?? 'N° Minos à venir'}</span> · {v.commande.lignes} ligne{v.commande.lignes > 1 ? 's' : ''}
              {v.commande.statut === 'EN_ATTENTE' ? ' · en attente' : ''}
            </Ligne>
          ) : v.idCommandeApk ? (
            <Ligne libelle="Commande">
              <span className="text-neutral-500">Commande liée, n° Minos à venir</span>
            </Ligne>
          ) : (
            <Ligne libelle="Aucune commande liée">{v.raisonAbsenceCommande?.libelle ?? '—'}</Ligne>
          )}
        </Section>
      )}

      {v.typeVisite !== 'PEM' && v.commandeEnRayon !== null ? (
        <Section titre="Commande à mettre en rayon">
          <Ligne libelle="À mettre en rayon">{v.commandeEnRayon ? 'Oui' : 'Non'}</Ligne>
          {v.colis.length > 0 ? (
            <Ligne libelle={`Colis (${v.colis.length})`}>
              <span className="font-mono text-xs">{v.colis.join(' · ')}</span>
            </Ligne>
          ) : null}
        </Section>
      ) : null}

      {v.kits.length > 0 ? (
        <Section titre="Distribution numérique par kit">
          {v.kits.map((k) => (
            <Ligne key={k.code} libelle={k.libelle ?? k.code}>
              <span className="font-mono text-xs text-neutral-400">{k.code}</span>
              {k.references > 0 ? <span className="ml-2">{k.references} réf.</span> : null}
            </Ligne>
          ))}
        </Section>
      ) : null}

      {v.indispensables.length > 0 ? (
        <Section titre={`Produits indispensables · ${absents.length} absent${absents.length > 1 ? 's' : ''} sur ${v.indispensables.length}`}>
          {v.indispensables.map((i) => (
            <Ligne key={i.code} libelle={i.libelle}>
              <Etat ok={i.present} />
            </Ligne>
          ))}
        </Section>
      ) : null}

      {v.promosOp.length > 0 ? (
        <Section titre="Opérations promotionnelles">
          {v.promosOp.map((p, i) => (
            <Ligne key={i} libelle={p.libelle ?? 'Promotion'}>
              <Etat ok={p.presente === true} oui="En place" non="Absente" />
            </Ligne>
          ))}
        </Section>
      ) : null}

      {v.reponses.length > 0 ? (
        <Section titre="Questionnaire de fin de visite">
          {v.reponses.map((r, i) => (
            <Ligne key={i} libelle={r.question}>
              {reponseLisible(r)}
            </Ligne>
          ))}
        </Section>
      ) : null}

      {v.lienAncienCrm && v.photos.length > 0 ? (
        <Section titre={`Photos · ${v.photos.length}`}>
          <p className="py-1 text-sm text-neutral-500">
            Cette visite vient de l&apos;ancien CRM, où ses photos sont restées.{' '}
            <a href={v.lienAncienCrm} target="_blank" rel="noopener noreferrer" className="font-semibold text-brand underline">
              Voir les photos sur l&apos;ancien CRM
            </a>
          </p>
        </Section>
      ) : groupesPhotos.length > 0 ? (
        <Section titre={`Photos · ${v.photos.length}`}>
          <div className="flex flex-col gap-4 py-1">
            {groupesPhotos.map((g) => (
              <div key={g.etape ?? 'autres'}>
                <p className="mb-2 flex items-center gap-1.5 text-sm text-neutral-500">
                  <Camera size={14} /> {g.libelle}
                </p>
                <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                  {g.photos.map((p) => (
                    <li key={p.id}>
                      <a href={`/visite-photo/${v.id}/${p.id}`} target="_blank" rel="noopener noreferrer">
                        {/* Photo relayée par /visite-photo (cookie de session) : pas d'optimisation d'image possible. */}
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={`/visite-photo/${v.id}/${p.id}`}
                          alt={g.libelle}
                          loading="lazy"
                          className="aspect-square w-full rounded-xl bg-neutral-100 object-cover"
                        />
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </Section>
      ) : null}
    </div>
  );
}
