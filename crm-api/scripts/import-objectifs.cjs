/*
 * Script CLI d'import des objectifs de CA annuels par magasin (export AscendoPilot, dataset « objectifs_magasins »).
 *
 * Source : GET <OBJECTIFS_API_URL>?annee=AAAA, clé dans l'en-tête X-API-Key. Réponse : { dataset, resultat: { annee,
 * nb_magasins, total_objectif, magasins: [{ code_client, code_normalise, magasin, direction, chef_secteur, promoteur,
 * magasin_actif, objectif_annuel, nb_marques }] } }. `code_client` est le code AS400 du client ; l'objectif annuel est
 * enregistré dans `objectifs` (un par client et par année, mis à jour s'il existe). Seule l'année 2027 est alimentée à
 * ce jour ; une année sans objectif répond une liste vide.
 *
 * Usage :  node scripts/import-objectifs.cjs [--annee=2027] [--dry-run] [--fichier=reponse.json]
 *   --annee    année des objectifs (défaut : celle que renvoie l'export)
 *   --dry-run  lit et rapproche, n'écrit rien en base
 *   --fichier  lit la réponse dans un fichier JSON au lieu d'appeler l'API
 * Variables (environnement ou crm-api/.env, jamais affichées) : OBJECTIFS_API_KEY, OBJECTIFS_API_URL (facultative),
 * DATABASE_URL. Ne jamais lancer contre la production sans accord explicite.
 */
const fs = require('node:fs');
const path = require('node:path');

const { PrismaClient } = require('@crm/database');
const { PrismaPg } = require('@prisma/adapter-pg');

const URL_PAR_DEFAUT = 'https://ascendopilot.abcosmetique.com/api/export/objectifs_magasins';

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

/** Même code sans zéros de tête, pour rapprocher « 3140 » de « 003140 ». */
const normaliser = (code) => String(code).trim().replace(/^0+(?=.)/, '');

/** Réponse de l'export (ou du fichier) : année et magasins ; échoue si la forme n'est pas celle attendue. */
async function lireReponse(env, anneeDemandee) {
  const fichier = option('fichier');
  let corps;
  if (fichier) {
    corps = JSON.parse(fs.readFileSync(String(fichier), 'utf8'));
  } else {
    const cle = env.OBJECTIFS_API_KEY;
    if (!cle) throw new Error('OBJECTIFS_API_KEY absente (environnement ou crm-api/.env).');
    const url = new URL(env.OBJECTIFS_API_URL || URL_PAR_DEFAUT);
    if (anneeDemandee) url.searchParams.set('annee', String(anneeDemandee));
    const res = await fetch(url, { headers: { 'X-API-Key': cle }, signal: AbortSignal.timeout(60_000) });
    if (!res.ok) throw new Error(`L'export des objectifs a répondu ${res.status}.`);
    corps = await res.json();
  }
  const r = corps && corps.resultat;
  if (!r || !Array.isArray(r.magasins)) throw new Error('Réponse inattendue : « resultat.magasins » manquant.');
  return { annee: Number(r.annee), magasins: r.magasins };
}

async function main() {
  const env = lireEnv();
  const demandee = option('annee') === undefined ? null : Number(option('annee'));
  if (demandee !== null && (!Number.isInteger(demandee) || demandee < 2000 || demandee > 2100)) {
    throw new Error('--annee invalide.');
  }
  const simulation = option('dry-run') === true;

  const reponse = await lireReponse(env, demandee);
  const annee = demandee ?? reponse.annee;
  if (!Number.isInteger(annee) || annee < 2000 || annee > 2100) throw new Error("Année de l'export invalide.");
  const lignes = reponse.magasins;
  if (!env.DATABASE_URL) throw new Error('DATABASE_URL introuvable (environnement ou crm-api/.env).');
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: env.DATABASE_URL }) });

  try {
    const clients = await prisma.client.findMany({ where: { deletedAt: null }, select: { id: true, codeAs400: true } });
    const exact = new Map(clients.map((c) => [c.codeAs400, c.id]));
    const normalise = new Map(clients.map((c) => [normaliser(c.codeAs400), c.id]));

    let ecrits = 0;
    let ignores = 0;
    let moisRejetes = 0;
    const inconnus = [];
    const vus = new Set();
    for (const ligne of lignes) {
      const code = ligne.code_client ? String(ligne.code_client).trim() : null;
      const brut = ligne.objectif_annuel;
      const montant = brut === null || brut === undefined || brut === '' ? NaN : Number(brut);
      if (!code || !Number.isFinite(montant) || montant < 0) {
        ignores++;
        continue;
      }
      const clientId = exact.get(code) ?? normalise.get(normaliser(ligne.code_normalise ?? code));
      if (!clientId) {
        inconnus.push(code);
        continue;
      }
      if (vus.has(clientId)) {
        ignores++; // deux lignes pour le même magasin : la première gagne
        continue;
      }
      vus.add(clientId);
      // Répartition mensuelle (janvier en premier) : acceptée seulement si 12 montants valides dont la somme égale
      // l'objectif annuel (à 1 € près) ; sinon elle est vidée et l'application retombe sur le douzième.
      const mois = Array.isArray(ligne.objectifs_mensuels) ? ligne.objectifs_mensuels.map((v) => (v === null || v === '' ? NaN : Number(v))) : [];
      const moisValides = mois.length === 12 && mois.every((v) => Number.isFinite(v) && v >= 0) && Math.abs(mois.reduce((a, b) => a + b, 0) - montant) <= 1;
      if (mois.length > 0 && !moisValides) moisRejetes++;
      const ciblesMois = moisValides ? mois : [];
      if (!simulation) {
        await prisma.objectif.upsert({
          where: { clientId_annee: { clientId, annee } },
          create: { clientId, annee, cibleCa: montant, ciblesMois },
          update: { cibleCa: montant, ciblesMois },
        });
      }
      ecrits++;
    }

    console.log(
      `${simulation ? '[simulation] ' : ''}Objectifs ${annee} : ${lignes.length} ligne(s) lue(s), ${ecrits} ${
        simulation ? 'à enregistrer' : 'enregistrée(s)'
      }, ${inconnus.length} magasin(s) introuvable(s), ${ignores} ligne(s) ignorée(s).`,
    );
    if (moisRejetes > 0) console.log(`Répartition mensuelle rejetée (pas 12 montants valides ou somme différente de l'annuel) : ${moisRejetes} magasin(s).`);
    if (inconnus.length > 0) console.log(`Codes introuvables (20 premiers) : ${inconnus.slice(0, 20).join(', ')}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => {
  console.error(`Échec : ${e.message}`);
  process.exit(1);
});
