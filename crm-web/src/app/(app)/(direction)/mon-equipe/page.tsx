import { BannierePage } from '@/components/banniere-page';
import { Users, UsersRound } from 'lucide-react';
import { requireRole, type Role } from '@/lib/roles';
import { cartesChefs, lignesPromoteurs, listerUtilisateurs } from '@/lib/equipe';
import { AvertissementIncomplet, CARTE, ListePromoteurs } from '@/components/equipe-ui';
import { EquipeDrBoard } from '@/components/equipe-dr-board';

export const metadata = { title: 'Mon équipe — Direction commerciale' };

// Chef de secteur : ses promoteurs. Directeur régional (et ADMIN, vue technique) : ses chefs de secteur ou ses promoteurs.
// DIRECTION exclu (même règle que la table des routes).
const ROLES_AUTORISES: readonly Role[] = ['CHEF_SECTEUR', 'DIRECTEUR_REGIONAL', 'ADMIN'];

function Indisponible() {
  return (
    <div className="flex flex-col gap-4">
      <BannierePage titre="Mon équipe" icone={UsersRound} image="equipe" />
      <p role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
        Équipe indisponible — l&apos;API est-elle démarrée ?
      </p>
    </div>
  );
}

export default async function MonEquipePage() {
  const acces = await requireRole(ROLES_AUTORISES);
  if (acces.refuse) return acces.refuse;
  const { me } = acces;

  // L'API restreint déjà la liste au périmètre du rôle ; on ne garde ici que ce qu'on présente.
  const users = await listerUtilisateurs();
  if (!users) return <Indisponible />;
  const chefs = users.filter((u) => u.role === 'CHEF_SECTEUR' && u.isActive);
  const promoteurs = users.filter((u) => u.role === 'COMMERCIAL' && u.isActive);

  // --- Chef de secteur : liste des promoteurs de son secteur ---
  if (me.role === 'CHEF_SECTEUR') {
    const promos = (await lignesPromoteurs(promoteurs, chefs)).sort((a, b) => a.nom.localeCompare(b.nom));
    return (
      <div className="flex flex-col gap-5">
        <BannierePage
          titre="Mon équipe"
          icone={UsersRound}
          image="equipe"
          sousTitre={
            <>
              {promos.length} promoteur{promos.length > 1 ? 's' : ''}
              {users.find((u) => u.id === me.id)?.secteur ? ` · ${users.find((u) => u.id === me.id)!.secteur!.nom}` : ''}
            </>
          }
        />
        <AvertissementIncomplet actif={promos.some((p) => p.incomplet)} />
        <ListePromoteurs promos={promos} vide="Aucun promoteur dans votre secteur." />
        <p className="text-center text-xs text-neutral-400">Touchez un promoteur pour voir ses visites, ses commandes et son planning.</p>
      </div>
    );
  }

  // --- Directeur régional / administrateur ---
  if (chefs.length === 0 && promoteurs.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        <BannierePage titre="Mon équipe" icone={UsersRound} image="equipe" />
        <div className={`${CARTE} p-10 text-center`}>
          <Users size={32} className="mx-auto text-accent" aria-hidden />
          <p className="mt-3 font-medium">Aucun chef de secteur ni promoteur dans votre périmètre.</p>
          <p className="mt-1 text-sm text-neutral-400">
            Les rattachements « directeur » sont synchronisés depuis l&apos;AD.
          </p>
        </div>
      </div>
    );
  }
  const promos = (await lignesPromoteurs(promoteurs, chefs)).sort((a, b) => a.nom.localeCompare(b.nom));
  const cartes = (await cartesChefs(chefs, promos)).sort((a, b) => a.nom.localeCompare(b.nom));
  return <EquipeDrBoard chefs={cartes} promos={promos} />;
}
