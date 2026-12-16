'use server';

import { revalidatePath } from 'next/cache';
import { serverFetch } from './api';
import { messageErreurApi } from './erreurs-api';
import { NEWS_ADMIN_ROLES } from './news';
import { erreurFichierNews } from './news-fichier';
import { exigerRole, messageRefus } from './roles';

/** Saisie renvoyée en cas d'échec : React vide les champs d'un formulaire après l'action, on les réaffiche. */
export type NewsValeurs = { titre: string; contenu: string; imageUrl: string; publiee: boolean };

/**
 * `newsId` : la news existe malgré l'échec (fichier refusé après création) ; le formulaire repasse en modification
 * de cette news, pour qu'un nouvel envoi ne crée pas de doublon.
 */
export type NewsFormState = { error: string | null; ok?: boolean; newsId?: string; valeurs?: NewsValeurs };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Envoi d'un fichier jusqu'à 10 Mo : plus large que le délai ordinaire de l'API. */
const DELAI_ENVOI_FICHIER_MS = 60_000;

/** Rafraîchit la page des news (chemin unique dans crm-web). */
function rafraichir() {
  revalidatePath('/news');
}

/**
 * Rôle autorisé (ADMIN, MARKETING) ? Renvoie un message d'erreur sinon : une action ne doit pas lever vers
 * l'utilisateur. Défense en profondeur : l'API reste juge (@Roles sur /news).
 */
async function controleRole(): Promise<string | null> {
  try {
    await exigerRole(NEWS_ADMIN_ROLES);
    return null;
  } catch (e) {
    return messageRefus(e, "Accès refusé : action réservée à l'administration et au marketing.");
  }
}

/** Message d'erreur lisible à partir d'une réponse d'API en échec. */
async function messageErreur(res: Response): Promise<string> {
  if (res.status === 403) return "Vous n'avez pas le droit d'administrer les news.";
  if (res.status === 404) return 'Cette news est introuvable (déjà supprimée ?).';
  return messageErreurApi(res, 'news');
}

/**
 * Crée (sans `id`) ou modifie (avec `id`) une news. `imageUrl` vide = pas d'image par adresse / retrait.
 * Champ « fichier » (photo ou PDF) : envoyé à l'API après l'enregistrement de la news (il remplace l'existant) ;
 * case « retirerFichier » : supprime le fichier actuel.
 */
export async function saveNews(_prev: NewsFormState, formData: FormData): Promise<NewsFormState> {
  const refus = await controleRole();
  if (refus) return { error: refus };

  const id = String(formData.get('id') ?? '').trim();
  const titre = String(formData.get('titre') ?? '').trim();
  const contenu = String(formData.get('contenu') ?? '').trim();
  const imageUrl = String(formData.get('imageUrl') ?? '').trim();
  const publiee = formData.get('publiee') === 'on';

  const valeurs: NewsValeurs = { titre, contenu, imageUrl, publiee };

  if (!titre || !contenu) return { error: 'Le titre et le contenu sont obligatoires.', valeurs };
  if (titre.length > 200) return { error: 'Le titre ne doit pas dépasser 200 caractères.', valeurs };
  if (contenu.length > 20000) return { error: 'Le contenu ne doit pas dépasser 20 000 caractères.', valeurs };
  // https uniquement (une image en http est interceptable, et un <img src> externe envoie l'IP du lecteur à un tiers :
  // on ne l'accepte qu'en https) ou un chemin du site. « // » et « /\ » sont refusés : le navigateur les lit comme
  // une adresse d'un autre site.
  if (imageUrl && (imageUrl.length > 500 || !/^(https:\/\/|\/(?![\/\\]))/i.test(imageUrl))) {
    return { error: "L'image doit être une adresse https ou un chemin commençant par « / » (500 caractères max).", valeurs };
  }
  if (id && !UUID.test(id)) return { error: 'Identifiant de news invalide.', valeurs };

  // Fichier (photo ou PDF) : contrôlé AVANT toute écriture, pour ne pas créer une news dont le fichier serait refusé.
  const brut = formData.get('fichier');
  const fichier = brut instanceof File && brut.size > 0 ? brut : null;
  if (fichier) {
    const refusFichier = erreurFichierNews(fichier);
    if (refusFichier) return { error: refusFichier, valeurs };
  }
  // Un nouveau fichier remplace l'existant : la case « Retirer » ne compte que sans nouveau fichier.
  const retirer = !fichier && formData.get('retirerFichier') === 'on';

  const payload = id
    ? { titre, contenu, imageUrl: imageUrl || null, publiee }
    : { titre, contenu, ...(imageUrl ? { imageUrl } : {}), publiee };

  let res: Response;
  try {
    res = await serverFetch(id ? `/news/${encodeURIComponent(id)}` : '/news', {
      method: id ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    return { error: "Impossible de joindre l'API.", valeurs };
  }
  if (!res.ok) return { error: await messageErreur(res), valeurs };

  let newsId = id;
  if (!newsId && (fichier || retirer)) {
    try {
      const cree = (await res.json()) as { id?: unknown };
      newsId = typeof cree.id === 'string' ? cree.id : '';
    } catch {
      newsId = '';
    }
  }
  if (!id) {
    // La news existe maintenant : si la suite échoue, le formulaire repasse en modification (pas de doublon).
    if (!fichier) {
      rafraichir();
      return { error: null, ok: true };
    }
    if (!UUID.test(newsId)) {
      rafraichir();
      return {
        error: "La news a été créée, mais l'envoi du fichier est impossible (réponse inattendue de l'API). Fermez ce formulaire, rouvrez la news et ajoutez le fichier.",
      };
    }
  }

  if (fichier || retirer) {
    const echec = fichier ? await envoyerFichier(newsId, fichier) : await retirerFichier(newsId);
    if (echec) {
      rafraichir();
      return {
        error: `${id ? 'La news a été enregistrée' : 'La news a été créée'}, mais ${fichier ? "l'envoi du fichier" : 'le retrait du fichier'} a échoué : ${echec}`,
        newsId,
        valeurs,
      };
    }
  }
  rafraichir();
  return { error: null, ok: true };
}

/** Envoie (ou remplace) le fichier d'une news ; renvoie un message d'erreur, ou null si tout s'est bien passé. */
async function envoyerFichier(id: string, fichier: File): Promise<string | null> {
  const corps = new FormData();
  corps.append('fichier', fichier, fichier.name);
  try {
    const res = await serverFetch(`/news/${encodeURIComponent(id)}/fichier`, {
      method: 'POST',
      body: corps,
      timeoutMs: DELAI_ENVOI_FICHIER_MS,
    });
    return res.ok ? null : await messageErreur(res);
  } catch {
    return "Impossible de joindre l'API.";
  }
}

/** Retire le fichier d'une news ; renvoie un message d'erreur, ou null. */
async function retirerFichier(id: string): Promise<string | null> {
  try {
    const res = await serverFetch(`/news/${encodeURIComponent(id)}/fichier`, { method: 'DELETE' });
    // 404 : plus de fichier (déjà retiré) = l'état voulu.
    return res.ok || res.status === 404 ? null : await messageErreur(res);
  } catch {
    return "Impossible de joindre l'API.";
  }
}

/** Publie ou dépublie une news (PATCH /news/:id). */
export async function setNewsPubliee(id: string, publiee: boolean): Promise<{ error: string | null }> {
  const refus = await controleRole();
  if (refus) return { error: refus };
  if (!UUID.test(id)) return { error: 'Identifiant de news invalide.' };
  let res: Response;
  try {
    res = await serverFetch(`/news/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ publiee }),
    });
  } catch {
    return { error: "Impossible de joindre l'API." };
  }
  if (!res.ok) return { error: await messageErreur(res) };
  rafraichir();
  return { error: null };
}

/** Supprime une news (DELETE /news/:id). */
export async function deleteNews(id: string): Promise<{ error: string | null }> {
  const refus = await controleRole();
  if (refus) return { error: refus };
  if (!UUID.test(id)) return { error: 'Identifiant de news invalide.' };
  let res: Response;
  try {
    res = await serverFetch(`/news/${encodeURIComponent(id)}`, { method: 'DELETE' });
  } catch {
    return { error: "Impossible de joindre l'API." };
  }
  if (!res.ok) return { error: await messageErreur(res) };
  rafraichir();
  return { error: null };
}
