'use server';

import { revalidatePath } from 'next/cache';
import { serverFetch } from './api';
import { exigerRole, messageRefus } from './roles';

// Suppression d'une visite ou d'une commande de test : ADMIN seul (même règle que l'API, qui reste juge).

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type SuppressionEtat = { erreur: string | null; ok: boolean; info?: string };

async function supprimer(chemin: string): Promise<{ res: Response | null; erreur: string | null }> {
  try {
    await exigerRole(['ADMIN']);
  } catch (e) {
    return { res: null, erreur: messageRefus(e, 'Réservé aux administrateurs.') };
  }
  try {
    const res = await serverFetch(chemin, { method: 'DELETE' });
    if (res.status === 404) return { res: null, erreur: 'Élément introuvable ou déjà supprimé.' };
    if (!res.ok) return { res: null, erreur: 'La suppression a échoué.' };
    return { res, erreur: null };
  } catch {
    return { res: null, erreur: "Impossible de joindre l'API." };
  }
}

export async function supprimerVisiteAdmin(id: string): Promise<SuppressionEtat> {
  if (!UUID.test(id)) return { erreur: 'Identifiant invalide.', ok: false };
  const { erreur } = await supprimer(`/visites/${encodeURIComponent(id)}`);
  if (erreur) return { erreur, ok: false };
  revalidatePath('/visites');
  return { erreur: null, ok: true };
}

export async function supprimerCommandeApkAdmin(id: string): Promise<SuppressionEtat> {
  if (!UUID.test(id)) return { erreur: 'Identifiant invalide.', ok: false };
  const { res, erreur } = await supprimer(`/commandes/apk/${encodeURIComponent(id)}/admin`);
  if (erreur || !res) return { erreur: erreur ?? 'La suppression a échoué.', ok: false };
  const r = (await res.json().catch(() => ({}))) as { exporteeMinos?: boolean; numeroMinos?: number | null };
  revalidatePath('/commandes');
  return {
    erreur: null,
    ok: true,
    info: r.exporteeMinos ? `Cette commande (n° Minos ${r.numeroMinos ?? '?'}) était déjà exportée : à annuler côté Minos.` : undefined,
  };
}
