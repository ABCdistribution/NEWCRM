import { serverFetch } from '@/lib/api';
import { cheminTelechargementVersion } from '@/lib/apk';
import { ErreurServiceIndisponible, exigerRole } from '@/lib/roles';

const reponseVide = (status: number) =>
  new Response(null, { status, headers: { 'X-Content-Type-Options': 'nosniff' } });

/**
 * Relais authentifié du téléchargement d'une version précise de l'APK de crm-app
 * (GET /admin/apk/telecharger/:nom côté API). ADMIN seul. Le nom est validé (regex stricte) puis encodé :
 * un nom invalide donne 404 sans appel API. Rôle refusé ou session absente : 404.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ nom: string }> }) {
  try {
    await exigerRole(['ADMIN']);
  } catch (e) {
    return reponseVide(e instanceof ErreurServiceIndisponible ? 503 : 404);
  }

  const { nom } = await params;
  const chemin = cheminTelechargementVersion(nom);
  if (!chemin) return reponseVide(404);

  let res: Response;
  try {
    res = await serverFetch(chemin, { timeoutMs: 300_000 });
  } catch {
    return reponseVide(502);
  }
  if (!res.ok || !res.body) return reponseVide(res.ok ? 502 : res.status);

  const headers: Record<string, string> = {
    'Content-Type': 'application/vnd.android.package-archive',
    'Content-Disposition': dispositionSure(res.headers.get('content-disposition')),
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-store',
  };
  const longueur = res.headers.get('content-length');
  if (longueur && /^\d+$/.test(longueur)) headers['Content-Length'] = longueur;
  return new Response(res.body, { headers });
}

/** Nom de fichier de l'API s'il est de la forme attendue ; sinon nom par défaut. */
function dispositionSure(valeur: string | null): string {
  return valeur && /^attachment; filename="[A-Za-z0-9._-]{1,80}\.apk"$/.test(valeur) ? valeur : 'attachment; filename="next-crm.apk"';
}
