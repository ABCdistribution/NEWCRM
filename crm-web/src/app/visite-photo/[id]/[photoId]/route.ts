import { serverFetch } from '@/lib/api';
import { ErreurServiceIndisponible, exigerRole, ROLES_COMMANDES_VISITES } from '@/lib/roles';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Seules ces images sont affichées en ligne ; tout autre type est refusé (404). */
const TYPES_IMAGE = new Set(['image/jpeg', 'image/png', 'image/webp']);

const reponseVide = (status: number) =>
  new Response(null, { status, headers: { 'X-Content-Type-Options': 'nosniff' } });

/**
 * Relais authentifié d'une photo de visite (le JWT est en cookie httpOnly), pour l'afficher sur la fiche d'une visite.
 * Rôle exigé : celui de la liste des visites ; ids UUID ; images uniquement ; nosniff. Le périmètre reste décidé par
 * l'API : le contrôle de rôle ci-dessous est une défense en profondeur. Un rôle refusé ou une session absente
 * reçoivent le même 404.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; photoId: string }> }) {
  const { id, photoId } = await params;
  if (!UUID.test(id) || !UUID.test(photoId)) return reponseVide(404);

  try {
    await exigerRole(ROLES_COMMANDES_VISITES);
  } catch (e) {
    return reponseVide(e instanceof ErreurServiceIndisponible ? 503 : 404);
  }

  let res: Response;
  try {
    res = await serverFetch(`/visites/${encodeURIComponent(id)}/photos/${encodeURIComponent(photoId)}`);
  } catch {
    return reponseVide(502);
  }
  if (!res.ok) return reponseVide(res.status);

  const type = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  if (!TYPES_IMAGE.has(type)) return reponseVide(404);
  const buf = await res.arrayBuffer();
  return new Response(buf, {
    headers: {
      'Content-Type': type,
      'Content-Disposition': 'inline',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, max-age=3600',
    },
  });
}
