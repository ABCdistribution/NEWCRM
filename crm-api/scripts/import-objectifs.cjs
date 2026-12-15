/*
 * Script CLI d'import des objectifs de CA annuels par magasin (export AscendoPilot, dataset « objectifs »).
 *
 * Source : GET <OBJECTIFS_API_URL>?niveau=magasin, clé dans l'en-tête X-API-Key (même clé que le dataset
 * directeurs_regionaux). Réponse : { dataset, total, lignes: [{ niveau, libelle: "003140 : LECLERC …",
 * mois: [12 valeurs], total_annuel }] }. Le code au début du libellé est le code AS400 du client ; l'objectif
 * annuel (total_annuel, à défaut la somme des 12 mois) est enregistré dans `objectifs` (un par client et par année,
 * mis à jour s'il existe). Les mois ne sont pas conservés : le CRM déduit le mensuel de l'annuel (÷ 12).
 *
 * Usage :  node scripts/import-objectifs.cjs [--annee=2026] [--dry-run] [--fichier=reponse.json]
 *   --annee    année des objectifs (défaut : année en cours)
 *   --dry-run  lit et rapproche, n'écrit rien en base
 *   --fichier  lit la réponse dans un fichier JSON au lieu d'appeler l'API
 * Variables (environnement ou crm-api/.env, jamais affichées) : OBJECTIFS_API_KEY, OBJECTIFS_API_URL (facultative),
 * DATABASE_URL. Ne jamais lancer contre la production sans accord explicite.
 */
const fs = require('node:fs');
const path = require('node:path');

const { PrismaClient } = require('@crm/database');
const { PrismaPg } = require('@prisma/adapter-pg');

const URL_PAR_DEFAUT = 'https://ascendopilot.abcosmetique.com/api/export/objectifs';

function lireEnv() {
  const env = {};
  try {
    const brut = fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8');
    for (const l of brut.split(/\r?\n/)) {
      const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*"?(.*?)"?\s*$/);
      if (m) env[m[1]] = m[2];
    }
  } catch {
    /* pas de .env : seul l'environnement du processus compte */
  }
  return { ...env, ...process.env };
}

const option = (nom) => {
  const a = process.argv.slice(2).find((x) => x === `--${nom}` || x.startsWith(`--${nom}=`));
  return a === undefined ? undefined : a.includes('=') ? a.slice(a.indexOf('=') + 1) : true;
};

/** Code AS400 au début du libellé (« 003140 : LECLERC … » → « 003140 »), null s'il manque. */
function codeDuLibelle(libelle) {
  const m = /^\s*([A-Za-z0-9]+)\s*:/.exec(String(libelle ?? ''));
  return m ? m[1] : null;
}

/** Même code sans zéros de tête, pour rapprocher « 3140 » de « 003140 ». */
const normaliser = (code) => String(code).trim().replace(/^0+(?=.)/, '');

/** Objectif annuel d'une ligne : total_annuel, à défaut la somme des mois ; null si ni l'un ni l'autre n'est exploitable. */
function objectifAnnuel(ligne) {
  const brut = ligne.total_annuel;
  const total = brut === null || brut === undefined || brut === '' ? NaN : Number(brut);
  if (Number.isFinite(total)) return total;
  if (Array.isArray(ligne.mois) && ligne.mois.length > 0) {
    const somme = ligne.mois.reduce((n, v) => n + (Number(v) || 0), 0);
    return Number.isFinite(somme) ? somme : null;
  }
  return null;
}

async function lireLignes(env) {
  const fichier = option('fichier');
  let corps;
  if (fichier) {
    corps = JSON.parse(fs.readFileSync(String(fichier), 'utf8'));
  } else {
    const cle = env.OBJECTIFS_API_KEY;
    if (!cle) throw new Error('OBJECTIFS_API_KEY absente (environnement ou crm-api/.env).');
    const url = new URL(env.OBJECTIFS_API_URL || URL_PAR_DEFAUT);
    url.searchParams.set('niveau', 'magasin');
    const res = await fetch(url, { headers: { 'X-API-Key': cle }, signal: AbortSignal.timeout(60_000) });
    if (!res.ok) throw new Error(`L'export des objectifs a répondu ${res.status}.`);
    corps = await res.json();
  }
  if (!corps || !Array.isArray(corps.lignes)) throw new Error('Réponse inattendue : « lignes » manquant.');
  return corps.lignes.filter((l) => !l.niveau || l.niveau === 'magasin');
}

async function main() {
  const env = lireEnv();
  const annee = Number(option('annee') ?? new Date().getFullYear());
  if (!Number.isInteger(annee) || annee < 2000 || annee > 2100) throw new Error('--annee invalide.');
  const simulation = option('dry-run') === true;

  const lignes = await lireLignes(env);
  if (!env.DATABASE_URL) throw new Error('DATABASE_URL introuvable (environnement ou crm-api/.env).');
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: env.DATABASE_URL }) });

  try {
    const clients = await prisma.client.findMany({ where: { deletedAt: null }, select: { id: true, codeAs400: true } });
    const exact = new Map(clients.map((c) => [c.codeAs400, c.id]));
    const normalise = new Map(clients.map((c) => [normaliser(c.codeAs400), c.id]));

    let ecrits = 0;
    let ignores = 0;
    const inconnus = [];
    const vus = new Set();
    for (const ligne of lignes) {
      const code = codeDuLibelle(ligne.libelle);
      const montant = objectifAnnuel(ligne);
      if (!code || montant === null || montant < 0) {
        ignores++;
        continue;
      }
      const clientId = exact.get(code) ?? normalise.get(normaliser(code));
      if (!clientId) {
        inconnus.push(code);
        continue;
      }
      if (vus.has(clientId)) {
        ignores++; // deux lignes pour le même magasin : la première gagne
        continue;
      }
      vus.add(clientId);
      if (!simulation) {
        await prisma.objectif.upsert({
          where: { clientId_annee: { clientId, annee } },
          create: { clientId, annee, cibleCa: montant },
          update: { cibleCa: montant },
        });
      }
      ecrits++;
    }

    console.log(
      `${simulation ? '[simulation] ' : ''}Objectifs ${annee} : ${lignes.length} ligne(s) lue(s), ${ecrits} ${
        simulation ? 'à enregistrer' : 'enregistrée(s)'
      }, ${inconnus.length} magasin(s) introuvable(s), ${ignores} ligne(s) ignorée(s).`,
    );
    if (inconnus.length > 0) console.log(`Codes introuvables (20 premiers) : ${inconnus.slice(0, 20).join(', ')}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(`Échec : ${e.message}`);
  process.exit(1);
});
