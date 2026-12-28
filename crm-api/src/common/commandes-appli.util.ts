import { Prisma } from '@crm/database';

/**
 * L'application mobile et la page Commandes du web ne montrent pas les commandes des sites web (W : Cdiscount, Amazon,
 * Fnac…) ni du SAV (D : SAV, échantillons, influenceurs, marketplaces). Le filtre est côté API, ce qui vaut aussi pour
 * les APK déjà installés.
 */
const TYPES_MASQUES = ['W', 'D'];

/** L'appli est reconnue à l'agent utilisateur par défaut de Dart (« Dart/3.x (dart:io) ») ; le web appelle depuis Node. */
export const estAppliMobile = (agent?: string): boolean => !!agent && agent.startsWith('Dart/');

/** Condition Prisma ; les commandes sans type sont gardées. */
export const SANS_WEB_NI_SAV: Prisma.CommandeWhereInput = {
  OR: [{ typeCmd: null }, { typeCmd: { notIn: TYPES_MASQUES } }],
};

/** Même condition en SQL, pour une requête brute où la table `commandes` porte l'alias `co`. */
export const SQL_SANS_WEB_NI_SAV = Prisma.sql`AND (co."typeCmd" IS NULL OR co."typeCmd" NOT IN (${Prisma.join(TYPES_MASQUES)}))`;
