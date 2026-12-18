/*
 * Rattrapage ponctuel : rattache les magasins à leur secteur/région AD d'après le champ `code_region` (colonnes 391-395)
 * du dernier fichier clients Minos (CLI_*.txt) du dossier d'import. Même règle que l'import (voir
 * src/common/region-minos.util.ts : TABLE ci-dessous à garder identique). Code inconnu / vide : client non touché.
 * Seul `clients.secteurId` est écrit ; secteurs NO / BENELUX créés au besoin (upsert par code).
 *
 * Usage :  node scripts/rattacher-regions-clients.cjs [--dry-run] [--fichier=/chemin/CLI_x.txt]
 *   --dry-run  compte par région, n'écrit rien (ni secteur, ni client)
 *   --fichier  fichier précis au lieu du dernier CLI_*.txt de IMPORT_DIR
 * Variables (environnement ou crm-api/.env, jamais affichées) : DATABASE_URL, IMPORT_DIR (facultative).
 * Ne jamais lancer en écriture contre la production sans accord explicite.
 */
const fs = require('node:fs');
const path = require('node:path');

const { PrismaClient } = require('@crm/database');
const { PrismaPg } = require('@prisma/adapter-pg');

/** Même table que CODE_REGION_MINOS_VERS_SECTEUR (region-minos.util.ts). */
const TABLE = { '001': 'IDF', '002': 'NE', '004': 'NO', '007': 'SO', '008': 'SE', '098': 'BENELUX', '009': 'COR' };
const NOMS = { IDF: 'Île-de-France', NE: 'Nord-Est', NO: 'Nord-Ouest', SO: 'Sud-Ouest', SE: 'Sud-Est', BENELUX: 'Benelux', COR: 'Corse' };

function lireEnv() {
  const env = {};
  try {
    const brut = fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8');
    for (const l of brut.split(/\r?\n/)) {
      const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*"?(.*?)"?\s*$/);
      if (m) env[m[1]] = m[2];
    }
  } catch {
    /* pas de .env */
  }
  return { ...env, ...process.env };
}

const option = (nom) => {
  const a = process.argv.slice(2).find((x) => x === `--${nom}` || x.startsWith(`--${nom}=`));
  return a === undefined ? undefined : a.includes('=') ? a.slice(a.indexOf('=') + 1) : true;
};

function dernierFichier(env) {
  const f = option('fichier');
  if (f && f !== true) return String(f);
  const dossier = env.IMPORT_DIR;
  if (!dossier) throw new Error('IMPORT_DIR introuvable : passer --fichier=...');
  const candidats = [dossier, path.join(dossier, 'dump_ref_as400')].filter((d) => fs.existsSync(d));
  const fichiers = candidats.flatMap((d) => fs.readdirSync(d).filter((n) => /^CLI_.*\.txt$/i.test(n)).map((n) => path.join(d, n)));
  if (fichiers.length === 0) throw new Error('Aucun CLI_*.txt dans le dossier d\'import.');
  return fichiers.sort((a, b) => path.basename(a).localeCompare(path.basename(b))).at(-1);
}

async function main() {
  const env = lireEnv();
  const dryRun = option('dry-run') === true;
  const sansBase = !env.DATABASE_URL;
  if (sansBase && !dryRun) throw new Error('DATABASE_URL introuvable (environnement ou crm-api/.env).');
  const fichier = dernierFichier(env);
  console.log(`${dryRun ? '[dry-run] ' : ''}Fichier : ${fichier}`);

  const parRegion = {};
  const ignores = {};
  const cibles = []; // { codeAs400, secteur }
  for (const ligne of fs.readFileSync(fichier, 'latin1').split(/\r?\n/)) {
    if (!ligne.trim()) continue;
    let codeAs400 = ligne.substring(4, 13).trim();
    const brut = ligne.substring(390, 395).trim();
    const secteur = Object.prototype.hasOwnProperty.call(TABLE, brut) ? TABLE[brut] : null;
    if (secteur && codeAs400) {
      parRegion[secteur] = (parRegion[secteur] ?? 0) + 1;
      cibles.push({ codeAs400, secteur });
    } else {
      const k = brut || '(vide)';
      ignores[k] = (ignores[k] ?? 0) + 1;
    }
  }

  if (sansBase) {
    // Dry-run sans base : décompte du fichier seul (clients non confrontés à la base).
    console.log('Clients rattachables par région (fichier seul, base non consultée) :', parRegion);
    console.log('Ignorés par code région (aucune écriture) :', ignores);
    return console.log('Dry-run : rien écrit.');
  }
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: env.DATABASE_URL }) });
  try {
    // Lecture seule : clients existants parmi les cibles, secteurs existants.
    const existants = new Set((await prisma.client.findMany({ where: { codeAs400: { in: cibles.map((c) => c.codeAs400) } }, select: { codeAs400: true } })).map((c) => c.codeAs400));
    const inconnusEnBase = cibles.filter((c) => !existants.has(c.codeAs400)).length;
    const secteurs = new Map((await prisma.secteur.findMany({ where: { code: { in: Object.keys(NOMS) } }, select: { id: true, code: true } })).map((s) => [s.code, s.id]));
    const manquants = Object.keys(NOMS).filter((c) => !secteurs.has(c));

    console.log('Clients rattachables par région :', parRegion);
    console.log('Ignorés par code région (aucune écriture) :', ignores);
    console.log(`Absents de la base (non rattachables) : ${inconnusEnBase} ; secteurs à créer : ${manquants.join(', ') || 'aucun'}`);
    if (dryRun) {
      const idsR = [...secteurs.values()];
      const prot = await prisma.client.count({ where: { codeAs400: { in: cibles.map((c) => c.codeAs400) }, secteurId: { not: null, notIn: idsR } } });
      console.log(`Clients ignorés (secteur existant non régional, conservé) : ${prot}`);
      return console.log('Dry-run : rien écrit.');
    }

    const regions = new Map((await prisma.region.findMany({ where: { code: { in: manquants } }, select: { id: true, code: true } })).map((r) => [r.code, r.id]));
    for (const code of manquants) {
      const regionId = regions.get(code);
      const s = await prisma.secteur.upsert({ where: { code }, create: { code, nom: NOMS[code], ...(regionId ? { regionId } : {}) }, update: {}, select: { id: true, code: true } });
      secteurs.set(code, s.id);
    }
    let ecrits = 0;
    let ignoresSecteur = 0;
    const idsRegionaux = [...secteurs.values()];
    for (const code of Object.keys(NOMS)) {
      const codes = cibles.filter((c) => c.secteur === code && existants.has(c.codeAs400)).map((c) => c.codeAs400);
      for (let i = 0; i < codes.length; i += 1000) {
        const lot = codes.slice(i, i + 1000);
        // Pose le secteur régional seulement si secteurId est NULL ou déjà un secteur AD régional.
        const r = await prisma.client.updateMany({
          where: { codeAs400: { in: lot }, OR: [{ secteurId: null }, { secteurId: { in: idsRegionaux } }] },
          data: { secteurId: secteurs.get(code) },
        });
        ecrits += r.count;
        const proteges = await prisma.client.findMany({
          where: { codeAs400: { in: lot }, secteurId: { not: null, notIn: idsRegionaux } },
          select: { codeAs400: true },
        });
        for (const p of proteges) console.log(`Ignoré (secteur existant non régional conservé) : ${p.codeAs400}`);
        ignoresSecteur += proteges.length;
      }
    }
    console.log(`${ecrits} client(s) rattaché(s) ; ${ignoresSecteur} ignoré(s) car leur secteur existant n'est pas un secteur AD régional.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
