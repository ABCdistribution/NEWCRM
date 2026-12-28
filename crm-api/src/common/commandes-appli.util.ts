import { Prisma } from '@crm/database';

/**
 * L'application mobile ne reçoit pas les commandes des sites web (W : Cdiscount, Amazon, Fnac…) ni du SAV (D : SAV,
 * échantillons, influenceurs, marketplaces). Le filtre est côté API pour valoir aussi pour les APK déjà installés.
 */
const TYPES_MASQUES = ['W', 'D'];

/** L'appli est reconnue à l'agent utilisateur par défaut de Dart (« Dart/3.x (dart:io) ») ; le web appelle depuis Node. */
export const estAppliMobile = (agent?: string): boolean => !!agent && agent.startsWith('Dart/');

/** Condition Prisma ; les commandes sans type sont gardées. */
export const SANS_WEB_NI_SAV: Prisma.CommandeWhereInput = {
  OR: [{ typeCmd: null }, { typeCmd: { notIn: TYPES_MASQUES } }],
};
