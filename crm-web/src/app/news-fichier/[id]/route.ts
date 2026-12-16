import { serverFetch } from '@/lib/api';
import { TYPES_FICHIER_NEWS, TYPES_IMAGE_NEWS } from '@/lib/news-fichier';
import { ErreurServiceIndisponible, exigerRole, TOUS_ROLES } from '@/lib/roles';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const reponseVide = (status: number) =>
  new Response(null, { status, headers: { 'X-Content-Type-Options': 'nosniff' } });

/**
 * Relais authentifié du fichier (photo ou PDF) d'une news (le JWT est en cookie httpOnly), pour l'afficher dans la
 * liste et le détail des news. Rôle exigé : celui de la page /news (tous les rôles) ; id UUID ; images et PDF
 * uniquement ; nosniff. Les brouillons restent réservés à ADMIN / MARKETING par l'API : le contrôle de rôle
 * ci-dessous est une défense en profondeur. Un rôle refusé ou une session absente reçoivent le même 404.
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
    res = await serverFetch(`/news/${encodeURIComponent(id)}/fichier`);
  } catch {
    return reponseVide(502);
  }
  if (!res.ok) return reponseVide(res.status);

  const type = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  if (!TYPES_FICHIER_NEWS.includes(type)) return reponseVide(404);
  const buf = await res.arrayBuffer();
  const headers: Record<string, string> = {
    'Content-Type': type,
    'Content-Disposition': 'inline',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, max-age=3600',
  };
  // Une image n'a besoin d'aucune ressource : toute autre charge est coupée.
  if (TYPES_IMAGE_NEWS.includes(type)) headers['Content-Security-Policy'] = "default-src 'none'; style-src 'unsafe-inline'";
  return new Response(buf, { headers });
}
