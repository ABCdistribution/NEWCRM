/** Informations sur l'APK de crm-app déposé sur le serveur (GET /admin/apk). */
export type ApkInfo = {
  disponible: boolean;
  nom?: string;
  tailleOctets?: number;
  modifieLe?: string;
  sha256?: string;
  version?: string;
  commit?: string;
  construitLe?: string;
};

/** Taille lisible en Mo (base 1024), virgule française ; « — » si inconnue. */
export function formaterTailleMo(octets: number | undefined | null): string {
  if (typeof octets !== 'number' || !Number.isFinite(octets) || octets < 0) return '—';
  const mo = octets / (1024 * 1024);
  return `${mo.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} Mo`;
}

/** Empreinte tronquée pour l'affichage (début…fin) ; renvoyée telle quelle si elle est courte. */
export function tronquerEmpreinte(sha: string | undefined | null, debut = 12, fin = 8): string {
  if (!sha) return '—';
  return sha.length <= debut + fin + 1 ? sha : `${sha.slice(0, debut)}…${sha.slice(-fin)}`;
}

/** Date et heure en français (Europe/Paris) ; « — » si absente ou invalide. */
export function formaterDateApk(iso: string | undefined | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short', timeZone: 'Europe/Paris' });
}

/** Version archivée de l'APK (GET /admin/apk/versions). */
export type ApkVersion = {
  nom: string;
  version?: string;
  commit?: string;
  construitLe?: string;
  tailleOctets: number;
  modifieLe: string;
};

/** Nom de fichier d'APK accepté par le relais (même règle que l'API) : jamais de chemin, `.apk` obligatoire. */
const NOM_APK_VALIDE = /^[A-Za-z0-9._-]{1,80}\.apk$/;

/** Vrai si le nom est un nom d'APK sûr (lettres, chiffres, `.`, `_`, `-`, extension `.apk`, pas de `..`). */
export function nomApkValide(nom: unknown): nom is string {
  return typeof nom === 'string' && NOM_APK_VALIDE.test(nom) && !nom.includes('..');
}

/** Chemin API du téléchargement d'une version ; null si le nom est invalide. */
export function cheminTelechargementVersion(nom: unknown): string | null {
  return nomApkValide(nom) ? `/admin/apk/telecharger/${encodeURIComponent(nom)}` : null;
}
