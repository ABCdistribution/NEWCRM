import type { Role } from './api';

/** Onglets de la page Commandes : saisies des promoteurs (appli mobile) ou commandes EDI (ERP). */
export type OngletCommandes = 'promoteurs' | 'edi';

export const ONGLETS_COMMANDES: readonly { id: OngletCommandes; label: string }[] = [
  { id: 'promoteurs', label: 'Commandes promoteurs' },
  { id: 'edi', label: 'Commandes EDI' },
];

/** Onglet d'ouverture : promoteurs pour un COMMERCIAL, EDI pour les autres rôles. */
export function ongletParDefaut(role: Role): OngletCommandes {
  return role === 'COMMERCIAL' ? 'promoteurs' : 'edi';
}

/** Valide `?onglet=` ; valeur absente, invalide ou répétée : onglet par défaut du rôle. */
export function parseOngletCommandes(valeur: unknown, role: Role): OngletCommandes {
  return valeur === 'promoteurs' || valeur === 'edi' ? valeur : ongletParDefaut(role);
}

/** Statut d'une commande saisie sur l'appli : brouillon jamais transmis à l'ERP, ou confirmée. */
export type StatutCommandeApk = 'EN_ATTENTE' | 'VALIDEE';

export const STATUTS_COMMANDE_APK: readonly { id: StatutCommandeApk; label: string }[] = [
  { id: 'EN_ATTENTE', label: 'En attente' },
  { id: 'VALIDEE', label: 'Confirmée' },
];

/** Valide `?statut=` (undefined si absent ou invalide). */
export function parseStatutApk(valeur: unknown): StatutCommandeApk | undefined {
  return valeur === 'EN_ATTENTE' || valeur === 'VALIDEE' ? valeur : undefined;
}

export function libelleStatutApk(statut: StatutCommandeApk): string {
  return statut === 'EN_ATTENTE' ? 'En attente' : 'Confirmée';
}
