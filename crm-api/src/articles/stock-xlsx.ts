import { inflateRawSync } from 'node:zlib';

/**
 * Lecture minimale du fichier INTERFACE_STOCK_DISPO_CRM.xlsx (un onglet, colonnes « Article » et « Stock »), sans
 * dépendance : un .xlsx est une archive zip de fichiers XML. Seuls le zip classique (pas de zip64) et les compressions
 * « stockée » et « deflate » sont gérés ; la taille décompressée est plafonnée.
 */
const MAX_FICHIER = 50 * 1024 * 1024;
const MAX_XML = 200 * 1024 * 1024;

function entrees(buf: Buffer): Map<string, { methode: number; tailleComp: number; tailleOrig: number; local: number }> {
  let fin = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65_535); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      fin = i;
      break;
    }
  }
  if (fin < 0) throw new Error('archive zip invalide');
  const nb = buf.readUInt16LE(fin + 10);
  let p = buf.readUInt32LE(fin + 16);
  const res = new Map<string, { methode: number; tailleComp: number; tailleOrig: number; local: number }>();
  for (let i = 0; i < nb; i++) {
    if (p + 46 > buf.length || buf.readUInt32LE(p) !== 0x02014b50) throw new Error('répertoire zip invalide');
    const methode = buf.readUInt16LE(p + 10);
    const tailleComp = buf.readUInt32LE(p + 20);
    const tailleOrig = buf.readUInt32LE(p + 24);
    const lNom = buf.readUInt16LE(p + 28);
    const lExtra = buf.readUInt16LE(p + 30);
    const lCom = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    res.set(buf.toString('utf8', p + 46, p + 46 + lNom), { methode, tailleComp, tailleOrig, local });
    p += 46 + lNom + lExtra + lCom;
  }
  return res;
}

function extraire(buf: Buffer, e: { methode: number; tailleComp: number; tailleOrig: number; local: number }): string {
  if (e.tailleOrig > MAX_XML) throw new Error('fichier xml trop volumineux');
  if (buf.readUInt32LE(e.local) !== 0x04034b50) throw new Error('entrée zip invalide');
  const debut = e.local + 30 + buf.readUInt16LE(e.local + 26) + buf.readUInt16LE(e.local + 28);
  const donnees = buf.subarray(debut, debut + e.tailleComp);
  if (e.methode === 0) return donnees.toString('utf8');
  if (e.methode === 8) return inflateRawSync(donnees, { maxOutputLength: MAX_XML }).toString('utf8');
  throw new Error(`compression zip non gérée (${e.methode})`);
}

const decoder = (s: string) =>
  s
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, '&');

export interface StockLu {
  /** code article (Article.codeAs400) → stock disponible */
  stocks: Map<string, number>;
  /** lignes ignorées (code vide, stock non entier…) */
  invalides: number;
}

export function lireStockXlsx(buf: Buffer): StockLu {
  if (buf.length > MAX_FICHIER) throw new Error('fichier trop volumineux');
  const zip = entrees(buf);
  const partages: string[] = [];
  const ssEntree = zip.get('xl/sharedStrings.xml');
  if (ssEntree) {
    for (const m of extraire(buf, ssEntree).matchAll(/<si>([\s\S]*?)<\/si>/g)) partages.push(decoder(m[1]));
  }
  const feuilleNom = zip.has('xl/worksheets/sheet1.xml')
    ? 'xl/worksheets/sheet1.xml'
    : [...zip.keys()].find((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n));
  if (!feuilleNom) throw new Error('aucun onglet trouvé');
  const xml = extraire(buf, zip.get(feuilleNom)!);

  const valeurs = (ligne: string): Record<string, string> => {
    const out: Record<string, string> = {};
    for (const c of ligne.matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const [, col, attrs, corps = ''] = c;
      let v = '';
      if (/t="inlineStr"/.test(attrs)) v = decoder(corps);
      else {
        const m = /<v>([\s\S]*?)<\/v>/.exec(corps);
        if (m) v = /t="s"/.test(attrs) ? (partages[Number(m[1])] ?? '') : decoder(m[1]);
      }
      out[col] = v.trim();
    }
    return out;
  };

  const lignes = [...xml.matchAll(/<row [^>]*>([\s\S]*?)<\/row>/g)].map((m) => m[1]);
  if (lignes.length === 0) throw new Error('onglet vide');
  const entete = valeurs(lignes[0]);
  const colArticle = Object.keys(entete).find((k) => entete[k] === 'Article');
  const colStock = Object.keys(entete).find((k) => entete[k] === 'Stock');
  if (!colArticle || !colStock) throw new Error('colonnes « Article » et « Stock » introuvables');

  const stocks = new Map<string, number>();
  let invalides = 0;
  for (const l of lignes.slice(1)) {
    const v = valeurs(l);
    const code = v[colArticle];
    const n = Number(v[colStock]);
    if (!code || !Number.isInteger(n) || Math.abs(n) > 2_000_000_000) {
      invalides++;
      continue;
    }
    stocks.set(code, n);
  }
  return { stocks, invalides };
}
