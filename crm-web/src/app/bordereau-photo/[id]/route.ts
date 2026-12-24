import { serverFetch } from '@/lib/api';
import { ErreurServiceIndisponible, exigerRole, TOUS_ROLES } from '@/lib/roles';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Seules ces images sont affichées en ligne ; tout autre type est refusé (404). */
const TYPES_IMAGE = new Set(['image/jpeg', 'image/png', 'image/webp']);

const reponseVide = (status: number) =>
  new Response(null, { status, headers: { 'X-Content-Type-Options': 'nosniff' } });

/**
 * Relais authentifié de la photo d'un bordereau de rappel (le JWT est en cookie httpOnly). Id UUID, images
 * uniquement, nosniff. Le périmètre reste décidé par l'API.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return reponseVide(404);

  try {
    await exigerRole(TOUS_ROLES);
  } catch (e) {
    return reponseVide(e instanceof ErreurServiceIndisponible ? 503 : 404);
  }

  let res: Response;
  try {
    res = await serverFetch(`/rappels/bordereaux/${encodeURIComponent(id)}/photo`);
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
