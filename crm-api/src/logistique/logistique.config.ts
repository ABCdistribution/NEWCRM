import { FLUX_LISIBLES, FluxLogistique } from './logistique.types';

/** Jeton d'injection de la configuration (lue une fois au démarrage). */
export const LOGISTIQUE_CONFIG = 'LOGISTIQUE_CONFIG';

export interface ConfigLogistique {
  /** true seulement si LOGISTIQUE_API_ACTIVE vaut « true » ET que l'URL et le jeton sont valides. */
  actif: boolean;
  /** URL de base de l'API DeliveryFlow (ex. https://hôte/deliveryflow/api/crm/v1). null si inactif. */
  baseUrl: string | null;
  /** Valeur complète du jeton, envoyée telle quelle en Bearer. Jamais journalisée ni exposée. */
  token: string | null;
  /** Flux lus (LOGISTIQUE_FLUX, défaut `messaging`). Jamais `web`. */
  flux: FluxLogistique[];
  /** Raison de la désactivation (sans valeur secrète), pour le journal de démarrage. */
  raison: string | null;
}

const FLUX_PAR_DEFAUT: FluxLogistique[] = ['messaging'];

/** Liste de flux « messaging,chartering » : valeurs inconnues et `web` écartés, doublons retirés, défaut `messaging`. */
export function lireFluxLogistique(brut: string | undefined): FluxLogistique[] {
  if (!brut || !brut.trim()) return [...FLUX_PAR_DEFAUT];
  const flux: FluxLogistique[] = [];
  for (const morceau of brut.split(',')) {
    const f = morceau.trim().toLowerCase();
    if ((FLUX_LISIBLES as readonly string[]).includes(f) && !flux.includes(f as FluxLogistique)) flux.push(f as FluxLogistique);
  }
  return flux.length > 0 ? flux : [...FLUX_PAR_DEFAUT];
}

/**
 * Lit LOGISTIQUE_API_ACTIVE / LOGISTIQUE_API_URL / LOGISTIQUE_API_TOKEN / LOGISTIQUE_FLUX. Absent ou différent de
 * « true » : désactivé, aucune requête ne part. L'URL est utilisée telle quelle (elle porte déjà `/api/crm/v1`).
 * HTTPS exigé, sauf boucle locale (tests).
 */
export function lireConfigLogistique(env: NodeJS.ProcessEnv = process.env): ConfigLogistique {
  const flux = lireFluxLogistique(env.LOGISTIQUE_FLUX);
  const inactif = (raison: string): ConfigLogistique => ({ actif: false, baseUrl: null, token: null, flux, raison });

  if (env.LOGISTIQUE_API_ACTIVE?.trim() !== 'true') return inactif('LOGISTIQUE_API_ACTIVE différent de « true »');

  const brut = env.LOGISTIQUE_API_URL?.trim();
  const token = env.LOGISTIQUE_API_TOKEN?.trim();
  if (!brut) return inactif('LOGISTIQUE_API_URL absente');
  if (!token) return inactif('LOGISTIQUE_API_TOKEN absent');

  let url: URL;
  try {
    url = new URL(brut);
  } catch {
    return inactif('LOGISTIQUE_API_URL invalide');
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) {
    return inactif('LOGISTIQUE_API_URL doit être en HTTPS');
  }
  // Pas d'identifiants, de paramètres ni d'ancre dans l'URL de base : le jeton passe uniquement par l'en-tête.
  url.username = '';
  url.password = '';
  url.search = '';
  url.hash = '';
  url.pathname = url.pathname.replace(/\/+$/, '');
  return { actif: true, baseUrl: url.toString().replace(/\/+$/, ''), token, flux, raison: null };
}
