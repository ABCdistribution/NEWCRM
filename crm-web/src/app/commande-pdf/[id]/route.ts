import { serverFetch } from '@/lib/api';
import { ErreurServiceIndisponible, exigerRole, ROLES_COMMANDES_VISITES } from '@/lib/roles';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const reponseVide = (status: number) =>
  new Response(null, { status, headers: { 'X-Content-Type-Options': 'nosniff' } });

/**
 * Relais authentifié du bon de commande PDF d'une commande saisie sur l'appli (le JWT est en cookie httpOnly), ouvert
 * depuis le détail de la commande. Rôle exigé : celui de la liste des commandes ; id UUID ; PDF uniquement ; nosniff.
 * Le périmètre reste décidé par l'API (hors périmètre : 404, même réponse que pour un rôle refusé).
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return reponseVide(404);

  try {
    await exigerRole(ROLES_COMMANDES_VISITES);
  } catch (e) {
    return reponseVide(e instanceof ErreurServiceIndisponible ? 503 : 404);
  }

  let res: Response;
  try {
    res = await serverFetch(`/commandes/apk/${encodeURIComponent(id)}/pdf`);
  } catch {
    return reponseVide(502);
  }
  if (!res.ok) return reponseVide(res.status);

  const type = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  if (type !== 'application/pdf') return reponseVide(404);
  const nom = /filename="([A-Za-z0-9_.-]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? 'bon-de-commande.pdf';
  return new Response(await res.arrayBuffer(), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${nom}"`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
    },
  });
}
