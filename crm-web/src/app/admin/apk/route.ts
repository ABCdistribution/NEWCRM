import { serverFetch } from '@/lib/api';
import { ErreurServiceIndisponible, exigerRole } from '@/lib/roles';

const reponseVide = (status: number) =>
  new Response(null, { status, headers: { 'X-Content-Type-Options': 'nosniff' } });

/**
 * Relais authentifié du téléchargement de l'APK de crm-app (le JWT est en cookie httpOnly, jamais côté
 * navigateur). ADMIN seul, comme l'API (GET /admin/apk/telecharger). Rôle refusé ou session absente : 404.
 * Le flux est relayé tel quel (sans le charger en mémoire) avec un nom de fichier fixe.
 */
export async function GET() {
  try {
    await exigerRole(['ADMIN']);
  } catch (e) {
    return reponseVide(e instanceof ErreurServiceIndisponible ? 503 : 404);
  }

  let res: Response;
  try {
    // Délai allongé : le fichier pèse plusieurs dizaines de Mo.
    res = await serverFetch('/admin/apk/telecharger', { timeoutMs: 300_000 });
  } catch {
    return reponseVide(502);
  }
  if (!res.ok || !res.body) return reponseVide(res.ok ? 502 : res.status);

  const headers: Record<string, string> = {
    'Content-Type': 'application/vnd.android.package-archive',
    'Content-Disposition': 'attachment; filename="crm-app.apk"',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-store',
  };
  const longueur = res.headers.get('content-length');
  if (longueur && /^\d+$/.test(longueur)) headers['Content-Length'] = longueur;
  return new Response(res.body, { headers });
}
