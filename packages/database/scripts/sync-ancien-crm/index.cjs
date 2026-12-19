#!/usr/bin/env node
/**
 * Synchronisation INCRÉMENTALE à sens unique : ancien CRM (MySQL « gescom ») -> nouveau CRM (Postgres).
 * Prévue pour tourner toutes les 15 minutes (cron, voir scripts/sync-ancien-crm.sh).
 *
 *   node scripts/sync-ancien-crm/index.cjs [options]          (depuis packages/database)
 *
 * Options
 *   --source=direct|staging   direct (défaut) : base de l'ancien CRM, compte crm_ro (OLD_CRM_MYSQL_*, SELECT seul)
 *                             staging : copie quotidienne db-mysql-staging (127.0.0.1:3307)
 *   --dry-run                 lit tout, décide tout, n'écrit RIEN (la session Postgres est en lecture seule)
 *   --baseline                n'écrit QUE les marqueurs techniques (voir ci-dessous), à lancer une fois avant le cron
 *   --domaines=a,b            parmi : utilisateurs, clients, planning, visites, commandes, prospects, news (défaut : tous)
 *   --depuis="AAAA-MM-JJ HH:MM:SS"  début de lecture (heure de l'ancien CRM) tant qu'un domaine n'a pas de curseur ;
 *                             sert aussi de date d'import de référence (voir --import-cutoff)
 *   --import-cutoff="AAAA-MM-JJ HH:MM:SS"  (UTC) lignes sans marqueur : non modifiées dans le nouveau CRM si leur
 *                             updatedAt est <= cette date (défaut : --depuis). Sans date, une ligne sans marqueur est protégée.
 *   --lot=N                   taille des lots de lecture (défaut 2000)
 *   --max-age-h=N             âge maximal toléré de la dernière activité de la source (défaut 72 en direct, 30 en staging)
 *   --chevauchement-min=N     recouvrement de lecture entre deux passages (défaut 30)
 *   --pg-base=nom             base Postgres cible (défaut crm ; PGBASE_SYNC) — pour tester sur une base jetable
 *   --etat=chemin             fichier d'état JSON (défaut /home/admininfo/logs/sync-ancien-crm.etat.json, non écrit en dry-run)
 *   --exemples=N              exemples listés par catégorie (dry-run, défaut 5)
 *
 * RÈGLES
 *  1. Sens unique : la source n'est lue que par des SELECT (garde dans `q`, session MySQL READ ONLY).
 *  2. Le NOUVEAU CRM FAIT FOI. Une ligne n'est réécrite que si elle n'a pas été modifiée dans le nouveau CRM :
 *     - seules les lignes d'origine ancien CRM sont adressées (UUID v5 déterministes) ; une ligne créée dans le nouveau
 *       CRM (UUID v4 : visite/planning/commande/prospect de l'app mobile, idApk, numéro) n'est jamais lue ni touchée ;
 *       un conflit de clé unique (idApk, numéro de commande…) avec une ligne du nouveau CRM est ignoré ;
 *     - table sync_ancien_crm_lignes : « updatedAt » posé par la synchro + version source. Si « updatedAt » diffère
 *       ensuite, la ligne a été modifiée dans le nouveau CRM -> marquée protégée, plus jamais réécrite ;
 *     - la mise à jour est conditionnelle en SQL (WHERE "updatedAt" = valeur vue) : pas de course avec l'application.
 *  3. Rôles, régions, activation des comptes : Active Directory. Un utilisateur existant n'est jamais modifié
 *     (seuls idRepr/poste vides sont complétés) ; un utilisateur absent est créé. `users.directeurId` et
 *     `secteurs.managerId` ne sont écrits que par un passage --baseline (champs vides) : les droits viennent de l'AD.
 *     (NB : la baseline saute actuellement le domaine « utilisateurs », donc en pratique ces champs ne sont plus écrits.)
 *  4. Avant tout : source joignable, tables/colonnes attendues, dernière activité récente, source non revenue en
 *     arrière ; sinon rien n'est écrit, journal + état d'erreur, code de sortie 2.
 *  5. Un domaine = une transaction Postgres (lignes + curseur) : tout ou rien. Verrou consultatif Postgres en plus du flock.
 *
 *  6. Lignes sautées « rejouables » (client, promoteur, article introuvable) : comptées par domaine
 *     (`ignoresRejouables` dans le rapport / fichier d'état) et signalées par un AVERTISSEMENT au journal. Pour les
 *     visites (client/promoteur manquant) et commandes mobiles (client/promoteur manquant, ou ligne dont l'article est
 *     inconnu : la commande n'est alors NI créée NI marquée), le curseur du domaine est retenu à la date source de la
 *     ligne la plus ancienne (au plus --retenue-max-jours=7 jours en arrière, au-delà : abandonnée et signalée) : elle
 *     est relue à chaque passage jusqu'à ce que la référence existe. Autres domaines : comptées et signalées seulement.
 *
 * Codes de sortie : 0 ok · 1 domaine(s) en erreur (les autres sont passés) · 2 source indisponible/périmée (rien écrit) ·
 * 3 configuration ou erreur interne.
 */
const fs = require('node:fs');
const path = require('node:path');
const mysql = require('mysql2/promise');
const { Client: PgClient } = require('pg');
require('dotenv').config({ path: path.resolve(__dirname, '../../../../.env'), quiet: true });
const M = require('../migrate-legacy/mappers.cjs');
const { s, ts } = M;

const env = process.env;
const DOMAINES = ['utilisateurs', 'clients', 'planning', 'visites', 'commandes', 'prospects', 'news'];
const MARQUEURS = 'sync_ancien_crm_lignes';
const CURSEURS = 'sync_ancien_crm_curseurs';

// ---------------------------------------------------------------- options, journal
const opt = {};
for (const a of process.argv.slice(2)) {
  const m = a.match(/^--([a-z0-9-]+)(?:=(.*))?$/);
  if (!m) { console.error(`argument inconnu : ${a}`); process.exit(3); }
  opt[m[1]] = m[2] === undefined ? true : m[2];
}
const DRY = !!opt['dry-run'];
const BASELINE = !!opt.baseline;
const SOURCE = opt.source ?? 'direct';
const LOT = Number(opt.lot ?? 2000);
const CHEVAUCHEMENT_MIN = Number(opt['chevauchement-min'] ?? 30);
const MAX_AGE_H = Number(opt['max-age-h'] ?? (SOURCE === 'staging' ? 30 : 72));
const EXEMPLES = Number(opt.exemples ?? 5);
const ETAT = opt.etat ?? '/home/admininfo/logs/sync-ancien-crm.etat.json';
const PG_BASE = opt['pg-base'] ?? env.PGBASE_SYNC ?? 'crm';

const secrets = () => [env.OLD_CRM_MYSQL_PASSWORD, env.MYSQL_STAGING_ROOT_PASSWORD, env.POSTGRES_PASSWORD, env.SYNC_PG_URL].filter(Boolean);
// Masque aussi tout mot de passe d'URL de connexion (proto://user:mdp@hote) y compris dans les messages d'erreur.
const propre = (txt) => secrets().reduce((t, x) => t.split(x).join('***'), String(txt)).replace(/([a-z][a-z0-9+.-]*:\/\/[^\s:@\/]*):[^\s@\/]*@/gi, '$1:***@');
const horodatage = (d = new Date()) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 19).replace('T', ' ');
const log = (msg) => console.log(`[${horodatage()}] ${propre(msg)}`);
const iso = (d) => d.toISOString();
/** 'AAAA-MM-JJ HH:MM:SS' (heure naïve de la source) moins n minutes. */
const moinsMinutes = (str, n) => new Date(Date.parse(`${str.replace(' ', 'T')}Z`) - n * 60000).toISOString().slice(0, 19).replace('T', ' ');
const param = (v) => (v instanceof Date ? v.toISOString().slice(0, 23).replace('T', ' ') : v ?? null);

class ErreurSource extends Error {}

// ---------------------------------------------------------------- état du passage
const R = {
  my: null, pg: null, dry: DRY, baseline: BASELINE, lot: LOT, borne: null,
  marqueursOk: false, curseurs: new Map(), ctx: null,
  rapport: { domaines: {} }, erreurs: [], exemples: new Map(),
};
const tableStat = (domaine, nom) => (R.rapport.domaines[domaine].tables[nom] ??= { lus: 0, crees: 0, misAJour: 0, inchanges: 0, protegees: 0, ignores: {} });
// Lignes sautées mais REJOUABLES (client / promoteur / article encore inconnu) : le curseur du domaine est alors
// retenu à leur date source (au plus RETENUE_MAX_JOURS en arrière) pour qu'elles soient relues au passage suivant.
const RETENUE_MAX_JOURS = Number(opt['retenue-max-jours'] ?? 7);
R.retenues = new Map();
const retenir = (domaine, src) => {
  const t = String(src ?? '').slice(0, 19);
  if (t.length < 19) return;
  const r = R.retenues.get(domaine) ?? { min: null, n: 0, abandonnes: 0 };
  if (t < moinsMinutes(R.borne, RETENUE_MAX_JOURS * 24 * 60)) r.abandonnes++; // trop ancienne : plus rejouée
  else { r.n++; if (!r.min || t < r.min) r.min = t; }
  R.retenues.set(domaine, r);
};
const ignorer = (st, motif, n = 1) => { st.ignores[motif] = (st.ignores[motif] || 0) + n; };
const exemple = (st, categorie, libelle) => {
  const cle = `${st._nom}|${categorie}`;
  const l = R.exemples.get(cle) ?? [];
  if (l.length < EXEMPLES) { l.push(libelle); R.exemples.set(cle, l); }
};

// ---------------------------------------------------------------- source MySQL (lecture seule)
async function ouvrirSource() {
  let cfg;
  if (SOURCE === 'direct') {
    for (const v of ['OLD_CRM_MYSQL_HOST', 'OLD_CRM_MYSQL_PORT', 'OLD_CRM_MYSQL_DATABASE', 'OLD_CRM_MYSQL_USER', 'OLD_CRM_MYSQL_PASSWORD']) if (!env[v]) throw new ErreurSource(`variable ${v} absente`);
    cfg = { host: env.OLD_CRM_MYSQL_HOST, port: Number(env.OLD_CRM_MYSQL_PORT), user: env.OLD_CRM_MYSQL_USER, password: env.OLD_CRM_MYSQL_PASSWORD, database: env.OLD_CRM_MYSQL_DATABASE };
  } else if (SOURCE === 'staging') {
    for (const v of ['MYSQL_STAGING_ROOT_PASSWORD', 'MYSQL_STAGING_DATABASE']) if (!env[v]) throw new ErreurSource(`variable ${v} absente`);
    cfg = { host: env.MIGRATION_SRC_HOST ?? '127.0.0.1', port: Number(env.MIGRATION_SRC_PORT ?? 3307), user: 'root', password: env.MYSQL_STAGING_ROOT_PASSWORD, database: env.MYSQL_STAGING_DATABASE };
  } else throw new Error(`--source inconnue : ${SOURCE} (direct|staging)`);
  try {
    R.my = await mysql.createConnection({ ...cfg, dateStrings: true, charset: 'UTF8MB4_GENERAL_CI', connectTimeout: 15000 });
    await R.my.query('SET SESSION TRANSACTION READ ONLY');
  } catch (e) {
    throw new ErreurSource(`connexion à la source (${SOURCE}) impossible : ${e.code ?? ''} ${e.message}`);
  }
  R.sourceInfo = { source: SOURCE, hote: cfg.host, base: cfg.database };
}
/** Unique point d'accès à la source : SELECT / SHOW uniquement. */
async function q(sql, params) {
  if (!/^\s*(SELECT|SHOW)\b/i.test(sql)) throw new Error('requête non autorisée sur la source (lecture seule)');
  return (await R.my.query(sql, params))[0];
}

/** Lecture par paquets (clé primaire croissante) d'une table source filtrée. */
async function* lire(table, where = '1=1', params = [], cols = '*') {
  let last = 0;
  for (;;) {
    const rows = await q(`SELECT ${cols} FROM \`${table}\` WHERE id > ? AND (${where}) ORDER BY id LIMIT ${LOT}`, [last, ...params]);
    if (!rows.length) return;
    last = rows[rows.length - 1].id;
    yield rows;
  }
}

// ---------------------------------------------------------------- pré-vérifications
const COLONNES_ATTENDUES = {
  user: ['id', 'id_profile', 'login', 'mail', 'displayname', 'name', 'givenname', 'poste', 'secteur', 'id_repr', 'actif', 'deleted'],
  visite: ['id', 'id_user', 'id_visite', 'id_client', 'date_creation', 'date_modification', 'deleted'],
  planning: ['id', 'id_repr', 'id_magasin', 'date_passage', 'id_plannification', 'date_creation', 'date_modification', 'deleted'],
  plannification: ['id', 'unique_id', 'id_repr', 'id_client', 'date_creation', 'date_modification', 'deleted'],
  tournee: ['id', 'id_repr', 'id_as400', 'date_creation', 'date_modification', 'deleted'],
  ref_client: ['id', 'id_as400', 'niveau_class', 'date_creation', 'date_modification', 'deleted'],
  ref_client_remarque: ['id', 'id_as400', 'remarque', 'date_creation', 'date_modification', 'deleted'],
  ref_client_periodicite: ['id', 'id_client_as400', 'id_periodicite', 'date_creation', 'date_modification', 'deleted'],
  ref_client_contact: ['id', 'id_ref_client', 'deleted'],
  commande_apk: ['id', 'user', 'id_magasin', 'date_creation', 'date_modification', 'deleted'],
  commande_apk_produits: ['id', 'id_commande_apk', 'id_produit', 'quantite'],
  commandes_as400: ['id', 'numero', 'code_client_cmd', 'code_article', 'no_ligne', 'date_creation'],
  prospect: ['id', 'appid', 'enseigne', 'nom', 'id_user', 'date_creation', 'date_modification', 'deleted'],
  visite_dn: ['id', 'id_visite'], visite_photo: ['id', 'id_visite'], visite_step: ['id', 'id_visite'], visite_promo: ['id', 'id_visite'],
};

async function verifierSource(domaines) {
  const pre = (R.rapport.preflight = { source: R.sourceInfo, controles: [] });
  const ok = (m) => { pre.controles.push(m); log(`pré-vérification : ${m}`); };
  const [{ n }] = await q('SELECT NOW() n');
  R.borne = String(n);
  const derive = Math.round((Date.parse(`${R.borne.replace(' ', 'T')}Z`) - Date.parse(`${horodatage().replace(' ', 'T')}Z`)) / 60000);
  ok(`source joignable (${SOURCE}), heure de la source ${R.borne} (écart avec ce serveur ${derive} min)`);

  const attendues = Object.keys(COLONNES_ATTENDUES);
  const cols = await q('SELECT table_name t, column_name c FROM information_schema.columns WHERE table_schema = DATABASE()');
  const presentes = new Map();
  for (const r of cols) { const t = r.t ?? r.T ?? r.TABLE_NAME; const c = r.c ?? r.C ?? r.COLUMN_NAME; if (!presentes.has(t)) presentes.set(t, new Set()); presentes.get(t).add(c); }
  const manquantes = [];
  for (const t of attendues) {
    const set = presentes.get(t);
    if (!set) { manquantes.push(`table ${t}`); continue; }
    for (const c of COLONNES_ATTENDUES[t]) if (!set.has(c)) manquantes.push(`${t}.${c}`);
  }
  if (manquantes.length) throw new ErreurSource(`schéma de la source inattendu, manque : ${manquantes.join(', ')}`);
  ok(`${attendues.length} tables et leurs colonnes attendues présentes`);

  const [{ nu }] = await q('SELECT COUNT(*) nu FROM `user`');
  const [{ nc }] = await q('SELECT COUNT(*) nc FROM ref_client');
  if (!nu || !nc) throw new ErreurSource(`source vide (user=${nu}, ref_client=${nc})`);
  ok(`volumes plausibles (user=${nu}, ref_client=${nc})`);

  // Dernière activité réellement vue côté source.
  const [v] = await q('SELECT date_creation d FROM visite ORDER BY id DESC LIMIT 1');
  const [c] = await q('SELECT date_creation d FROM commande_apk ORDER BY id DESC LIMIT 1');
  const [p] = await q('SELECT MAX(date_modification) d FROM planning');
  const dates = [v?.d, c?.d, p?.d].filter(Boolean).map(String).sort();
  const derniere = dates[dates.length - 1];
  if (!derniere) throw new ErreurSource('aucune activité trouvée dans la source');
  pre.derniereActiviteSource = derniere;
  const ageH = (Date.parse(`${R.borne.replace(' ', 'T')}Z`) - Date.parse(`${derniere.replace(' ', 'T')}Z`)) / 3600000;
  pre.ageDerniereActiviteH = Math.round(ageH * 10) / 10;
  if (ageH > MAX_AGE_H) throw new ErreurSource(`source périmée : dernière activité ${derniere} (${pre.ageDerniereActiviteH} h, seuil ${MAX_AGE_H} h)`);
  ok(`dernière activité de la source : ${derniere} (${pre.ageDerniereActiviteH} h, seuil ${MAX_AGE_H} h)`);

  if (SOURCE === 'staging') {
    const [t] = await q("SELECT MAX(create_time) d FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name IN ('visite','planning','commande_apk')");
    const age = (Date.parse(`${R.borne.replace(' ', 'T')}Z`) - Date.parse(`${String(t.d).replace(' ', 'T')}Z`)) / 3600000;
    pre.copieStagingLe = String(t.d);
    if (age > MAX_AGE_H) throw new ErreurSource(`copie de staging trop ancienne : ${t.d} (${Math.round(age)} h, seuil ${MAX_AGE_H} h)`);
    ok(`copie de staging du ${t.d}`);
  }

  // La source ne doit pas être « revenue en arrière » (restauration d'une vieille sauvegarde, mauvaise base).
  const vu = R.curseurs.get('_source')?.derniere_modif_source;
  if (vu && derniere < moinsMinutes(vu, 60)) throw new ErreurSource(`la source a reculé : dernière activité ${derniere} < ${vu} vue au passage précédent`);
  R.derniereActivite = derniere;
}

// ---------------------------------------------------------------- Postgres cible
async function ouvrirCible() {
  if (!env.POSTGRES_PASSWORD && !env.SYNC_PG_URL) throw new Error('POSTGRES_PASSWORD absent');
  R.pg = env.SYNC_PG_URL
    ? new PgClient({ connectionString: env.SYNC_PG_URL })
    : new PgClient({ host: env.MIGRATION_DST_HOST ?? '127.0.0.1', port: Number(env.MIGRATION_DST_PORT ?? 5432), user: 'crm', password: env.POSTGRES_PASSWORD, database: PG_BASE });
  await R.pg.connect();
  R.sourceInfo = { ...R.sourceInfo, cible: PG_BASE };
  if (DRY) await R.pg.query('SET default_transaction_read_only = on'); // garantie au niveau base : aucune écriture possible
  const t = (await R.pg.query('SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema() AND table_name = ANY($1)', [[MARQUEURS, CURSEURS]])).rows.map((r) => r.table_name);
  R.marqueursOk = t.length === 2;
  if (!R.marqueursOk && !DRY) throw new Error(`tables ${MARQUEURS} / ${CURSEURS} absentes : appliquer la migration 20261218120000_sync_ancien_crm (prisma migrate deploy) avant la première synchro`);
  if (R.marqueursOk) for (const r of (await R.pg.query(`SELECT domaine, curseur, derniere_modif_source FROM ${CURSEURS}`)).rows) R.curseurs.set(r.domaine, r);
  if (!DRY) {
    const { rows } = await R.pg.query("SELECT pg_try_advisory_lock(hashtext('sync-ancien-crm')) ok");
    if (!rows[0].ok) throw new Error('un autre passage tient le verrou Postgres, abandon');
  }
}

/** Curseur (heure source) d'un domaine : stocké, sinon --depuis ; en écriture sans aucun des deux, refus. */
function curseurDe(domaine) {
  if (BASELINE) return '1970-01-01 00:00:00';
  const c = R.curseurs.get(domaine)?.curseur;
  if (c) return c;
  if (opt.depuis && opt.depuis !== true) return String(opt.depuis);
  if (DRY) { const d = moinsMinutes(R.borne, 48 * 60); log(`   (aucun curseur pour ${domaine} : simulation depuis ${d}, 48 h)`); return d; }
  throw new Error(`aucun curseur pour « ${domaine} » : lancer d'abord --baseline puis un passage avec --depuis="AAAA-MM-JJ HH:MM:SS" (date du dernier import)`);
}
const CUTOFF = (() => { const v = opt['import-cutoff'] ?? opt.depuis; return v && v !== true ? String(v) : null; })();

// ---------------------------------------------------------------- contexte (correspondances legacy -> uuid)
async function chargerCtx() {
  const ctx = { userById: new Map(), userByRepr: new Map(), userByLogin: new Map(), client: new Map(), article: new Map(), secteur: new Map(), region: new Map(), secteurDeUser: new Map() };
  for (const r of (await R.pg.query('SELECT id, "codeAs400" c FROM clients')).rows) ctx.client.set(r.c, r.id);
  for (const r of (await R.pg.query('SELECT id, "codeAs400" c FROM articles')).rows) ctx.article.set(r.c, r.id);
  for (const r of (await R.pg.query('SELECT id, code FROM secteurs')).rows) ctx.secteur.set(r.code, r.id);
  for (const r of (await R.pg.query('SELECT id, code FROM regions')).rows) ctx.region.set(r.code, r.id);
  const pgUsers = (await R.pg.query('SELECT id, lower(username) u, "secteurId" sid FROM users')).rows;
  for (const r of pgUsers) { ctx.userByLogin.set(r.u, r.id); if (r.sid) ctx.secteurDeUser.set(r.id, r.sid); }
  for (const u of await q('SELECT id, login, id_repr FROM `user`')) {
    const id = ctx.userByLogin.get(String(u.login).toLowerCase());
    if (!id) continue;
    ctx.userById.set(u.id, id);
    if (s(u.id_repr)) ctx.userByRepr.set(s(u.id_repr), id);
  }
  R.ctx = ctx;
  return ctx;
}

// ---------------------------------------------------------------- écriture
async function tenter(fn) {
  await R.pg.query('SAVEPOINT sp');
  try { const r = await fn(); await R.pg.query('RELEASE SAVEPOINT sp'); return r; } catch (e) { await R.pg.query('ROLLBACK TO SAVEPOINT sp'); throw e; }
}
const guillemets = (c) => `"${c}"`;
const cmp19 = (a, b) => String(a).slice(0, 19).localeCompare(String(b).slice(0, 19));
const messageCourt = (e) => `${e.code ?? 'erreur'} ${String(e.message).split('\n')[0]}`.slice(0, 160);

/** Crée les lignes absentes, ne modifie jamais l'existant (tables satellites, créations pures). */
async function creerSeulement(st, table, items) {
  if (!items.length) return new Set();
  const uniques = [...new Map(items.map((i) => [i.row.id, i])).values()];
  const existants = new Set((await R.pg.query(`SELECT id FROM "${table}" WHERE id = ANY($1::uuid[])`, [uniques.map((i) => i.row.id)])).rows.map((r) => r.id));
  const nouveaux = uniques.filter((i) => !existants.has(i.row.id));
  if (existants.size) ignorer(st, 'déjà présente', existants.size);
  if (!nouveaux.length) return new Set();
  if (DRY) {
    st.crees += nouveaux.length;
    for (const i of nouveaux) exemple(st, 'créées', i.label ?? i.row.id);
    return new Set(nouveaux.map((i) => i.row.id));
  }
  const cols = Object.keys(nouveaux[0].row);
  const par = Math.max(1, Math.floor(30000 / cols.length));
  const crees = new Set();
  for (let i = 0; i < nouveaux.length; i += par) {
    const lot = nouveaux.slice(i, i + par);
    const p = [];
    const valeurs = lot.map((it) => `(${cols.map((c) => { p.push(param(it.row[c])); return `$${p.length}`; }).join(',')})`).join(',');
    const sql = `INSERT INTO "${table}" (${cols.map(guillemets).join(',')}) VALUES ${valeurs} ON CONFLICT DO NOTHING RETURNING id`;
    let res;
    try { res = await tenter(() => R.pg.query(sql, p)); } catch (e) {
      // repli ligne à ligne : une ligne en défaut (clé étrangère…) ne bloque pas les autres
      res = { rows: [] };
      for (const it of lot) {
        try {
          const pp = cols.map((c) => param(it.row[c]));
          const r1 = await tenter(() => R.pg.query(`INSERT INTO "${table}" (${cols.map(guillemets).join(',')}) VALUES (${cols.map((_, k) => `$${k + 1}`).join(',')}) ON CONFLICT DO NOTHING RETURNING id`, pp));
          res.rows.push(...r1.rows);
        } catch (e2) { ignorer(st, `erreur d'écriture : ${messageCourt(e2)}`); }
      }
    }
    for (const r of res.rows) crees.add(r.id);
    if (res.rows.length < lot.length) ignorer(st, 'conflit de clé unique (existe côté nouveau CRM)', lot.length - res.rows.length);
  }
  st.crees += crees.size;
  return crees;
}

/**
 * Lignes d'origine ancien CRM modifiables : crée, met à jour, ou protège (voir règles en tête de fichier).
 * items : { row (colonnes Prisma, id inclus), src (version source, texte), supprime, label }.
 * Renvoie l'ensemble des ids écrits (créés ou mis à jour).
 */
async function synchroniser(st, table, items) {
  const ecrits = new Set();
  if (!items.length) return ecrits;
  const uniques = [...new Map(items.map((i) => [i.row.id, i])).values()];
  const ids = uniques.map((i) => i.row.id);
  const existants = new Map((await R.pg.query(`SELECT id, "updatedAt"::text u FROM "${table}" WHERE id = ANY($1::uuid[])`, [ids])).rows.map((r) => [r.id, r.u]));
  const marqueurs = new Map();
  if (R.marqueursOk) {
    for (const r of (await R.pg.query(`SELECT row_id, source_modif sm, row_updated_at::text u, protege p FROM ${MARQUEURS} WHERE table_name = $1 AND row_id = ANY($2::uuid[])`, [table, ids])).rows) marqueurs.set(r.row_id, r);
  }
  const aCreer = [], aMaj = [], aProteger = [], aAdopter = [];

  for (const it of uniques) {
    const u = existants.get(it.row.id);
    const m = marqueurs.get(it.row.id);
    if (u === undefined) {
      if (BASELINE) ignorer(st, 'absente du nouveau CRM');
      else if (it.supprime) ignorer(st, 'supprimée dans l\'ancien CRM, jamais créée');
      else aCreer.push(it);
      continue;
    }
    if (BASELINE) { if (m) ignorer(st, 'déjà référencée'); else aProteger.push({ it, u, baseline: true }); continue; }
    if (m?.p) { st.protegees++; exemple(st, 'protégées', it.label ?? it.row.id); continue; }
    if (m) {
      if (u !== m.u) { aProteger.push({ it, u }); continue; } // modifiée dans le nouveau CRM depuis la dernière synchro
      if (m.sm === it.src) { st.inchanges++; continue; }
      aMaj.push({ it, u });
      continue;
    }
    // Pas de marqueur (ligne issue de l'import unique) : date d'import de référence.
    if (!CUTOFF) { st.protegees++; ignorer(st, 'sans marqueur ni date d\'import (--baseline / --depuis requis)'); continue; }
    if (cmp19(u, CUTOFF) > 0) { aProteger.push({ it, u }); continue; }
    aAdopter.push({ it, u });
  }

  // --- protégées : modifiées dans le nouveau CRM (ou, en baseline, état initial des marqueurs)
  for (const { it, u, baseline } of aProteger) {
    const protege = baseline ? cmp19(u, CUTOFF ?? '9999') > 0 : true;
    if (protege) { st.protegees++; exemple(st, 'protégées', it.label ?? it.row.id); } else st.inchanges++;
    if (!DRY && R.marqueursOk) {
      await R.pg.query(`INSERT INTO ${MARQUEURS} (table_name, row_id, source_modif, row_updated_at, protege) VALUES ($1,$2,$3,$4::timestamp,$5)
        ON CONFLICT (table_name, row_id) DO UPDATE SET protege = EXCLUDED.protege OR ${MARQUEURS}.protege`, [table, it.row.id, baseline ? null : it.src, u, protege]);
    }
  }
  if (BASELINE) return ecrits;

  // --- lignes sans marqueur mais non modifiées depuis l'import : adoptées (mises à jour si la source a bougé)
  for (const a of aAdopter) aMaj.push(a);

  // --- créations
  for (const it of aCreer) {
    exemple(st, 'créées', it.label ?? it.row.id);
    if (DRY) { st.crees++; ecrits.add(it.row.id); continue; }
    const cols = Object.keys(it.row).filter((c) => c !== 'updatedAt');
    const p = cols.map((c) => param(it.row[c]));
    const sql = `WITH i AS (INSERT INTO "${table}" (${cols.map(guillemets).join(',')}, "updatedAt") VALUES (${cols.map((_, k) => `$${k + 1}`).join(',')}, (clock_timestamp() AT TIME ZONE 'UTC')) ON CONFLICT DO NOTHING RETURNING id, "updatedAt")
      INSERT INTO ${MARQUEURS} (table_name, row_id, source_modif, row_updated_at, protege) SELECT $${cols.length + 1}, id, $${cols.length + 2}, "updatedAt", false FROM i`;
    try {
      const r = await tenter(() => R.pg.query(sql, [...p, table, it.src]));
      if (r.rowCount) { st.crees++; ecrits.add(it.row.id); } else ignorer(st, 'conflit de clé unique (existe côté nouveau CRM)');
    } catch (e) { ignorer(st, `erreur d'écriture : ${messageCourt(e)}`); }
  }

  // --- mises à jour conditionnelles
  for (const { it, u } of aMaj) {
    exemple(st, 'mises à jour', it.label ?? it.row.id);
    if (DRY) { st.misAJour++; ecrits.add(it.row.id); continue; }
    const cols = Object.keys(it.row).filter((c) => !['id', 'createdAt', 'updatedAt'].includes(c));
    const p = cols.map((c) => param(it.row[c]));
    const n = cols.length;
    const sql = `WITH u AS (UPDATE "${table}" SET ${cols.map((c, k) => `"${c}" = $${k + 1}`).join(', ')}, "updatedAt" = (clock_timestamp() AT TIME ZONE 'UTC')
        WHERE id = $${n + 1} AND "updatedAt" = $${n + 2}::timestamp RETURNING id, "updatedAt")
      INSERT INTO ${MARQUEURS} (table_name, row_id, source_modif, row_updated_at, protege) SELECT $${n + 3}, id, $${n + 4}, "updatedAt", false FROM u
      ON CONFLICT (table_name, row_id) DO UPDATE SET source_modif = EXCLUDED.source_modif, row_updated_at = EXCLUDED.row_updated_at, protege = false, synchronise_le = (now() AT TIME ZONE 'UTC')`;
    try {
      const r = await tenter(() => R.pg.query(sql, [...p, it.row.id, u, table, it.src]));
      if (r.rowCount) { st.misAJour++; ecrits.add(it.row.id); } else { st.protegees++; ignorer(st, 'modifiée pendant le passage'); }
    } catch (e) { ignorer(st, `erreur d'écriture : ${messageCourt(e)}`); }
  }
  return ecrits;
}

/** Convertit une ligne source en item de synchronisation. */
const item = (row, src, brut, label) => ({ row, src: String(src ?? ''), supprime: !!brut?.deleted, label });
const modifSql = 'COALESCE(date_modification, date_creation) >= ?';
const srcDe = (r) => r.date_modification || r.date_creation;

// ---------------------------------------------------------------- domaines
const domaines = {};

/** Utilisateurs : création des absents ; jamais de modification de rôle / région / activation (AD). */
domaines.utilisateurs = async (d) => {
  const st = tableStat('utilisateurs', 'users');
  st._nom = 'users';
  const legacy = await q('SELECT id, id_profile, login, mail, displayname, name, givenname, poste, secteur, id_repr, actif, deleted FROM `user`');
  st.lus = legacy.length;
  const existing = (await R.pg.query('SELECT id, lower(username) u, lower(email) e, "idRepr" r, poste FROM users')).rows;
  const byLogin = new Map(existing.map((r) => [r.u, r]));
  const used = { email: new Set(existing.map((r) => r.e).filter(Boolean)), repr: new Set(existing.map((r) => r.r).filter(Boolean)) };
  const nouveaux = [], completer = [];
  for (const u of legacy) {
    const login = s(u.login)?.toLowerCase();
    if (!login) { ignorer(st, 'login vide'); continue; }
    const found = byLogin.get(login);
    const repr = s(u.id_repr);
    if (found) {
      if (repr && !found.r && !used.repr.has(repr)) { used.repr.add(repr); completer.push({ id: found.id, repr, poste: s(u.poste), login }); }
      else st.inchanges++;
      continue;
    }
    const row = M.mapUserNouveau(u, R.ctx, used);
    if (row._skip) { ignorer(st, row._skip); continue; }
    if (row.email) used.email.add(row.email);
    if (row.idRepr) used.repr.add(row.idRepr);
    nouveaux.push({ row, label: login });
  }
  await creerSeulement(st, 'users', nouveaux);
  for (const c of completer) {
    exemple(st, 'complétés (idRepr/poste)', c.login);
    if (DRY) { st.misAJour++; continue; }
    const r = await R.pg.query('UPDATE users SET "idRepr" = $2, poste = COALESCE(poste, $3) WHERE id = $1 AND "idRepr" IS NULL', [c.id, c.repr, c.poste]);
    st.misAJour += r.rowCount;
  }
  if (!DRY) await chargerCtx();
  // Hiérarchie DR -> équipe et secteurs gérés : les droits viennent de l'Active Directory. Ces deux champs ne sont
  // écrits QUE lors du passage d'initialisation --baseline (champs encore vides) ; jamais en passage courant.
  if (!BASELINE) return;
  const h = tableStat('utilisateurs', 'hierarchie'); h._nom = 'hierarchie';
  for (const r of await q('SELECT id_dr, id_repr FROM hierarchie')) {
    h.lus++;
    const dr = R.ctx.userByRepr.get(s(r.id_dr)), m = R.ctx.userByRepr.get(s(r.id_repr));
    if (!dr || !m || dr === m) { ignorer(h, 'non résolue'); continue; }
    if (DRY) continue;
    const x = await R.pg.query('UPDATE users SET "directeurId" = $1 WHERE id = $2 AND "directeurId" IS NULL', [dr, m]);
    if (x.rowCount) h.misAJour++; else h.inchanges++;
  }
  const g = tableStat('utilisateurs', 'secteurs_geres'); g._nom = 'secteurs_geres';
  for (const r of await q('SELECT s.id_as400 code, us.id_as400_user uid FROM user_secteur us JOIN ref_secteur s ON s.id = us.id_as400_secteur')) {
    g.lus++;
    const u = R.ctx.userById.get(r.uid), sec = R.ctx.secteur.get(s(r.code));
    if (!u || !sec) { ignorer(g, 'non résolu'); continue; }
    if (DRY) continue;
    const x = await R.pg.query('UPDATE secteurs SET "managerId" = $1 WHERE id = $2 AND "managerId" IS NULL', [u, sec]);
    if (x.rowCount) g.misAJour++; else g.inchanges++;
  }
};

/** Clients : création des absents ; classe (niveauClass) reprise seulement si elle est vide dans le nouveau CRM. */
domaines.clients = async (d, cur) => {
  const st = tableStat('clients', 'clients'); st._nom = 'clients';
  const sansClasse = new Set((await R.pg.query('SELECT "codeAs400" c FROM clients WHERE "niveauClass" IS NULL')).rows.map((r) => r.c));
  for await (const rows of lire('ref_client', `deleted = 0 AND ${modifSql}`, [cur])) {
    st.lus += rows.length;
    const nouveaux = [], classes = [];
    for (const c of rows) {
      const m = M.mapClient(c, R.ctx);
      if (m._skip) { ignorer(st, m._skip); continue; }
      if (!R.ctx.client.has(m.codeAs400)) nouveaux.push({ row: m, label: m.codeAs400 });
      else if (m.niveauClass && sansClasse.has(m.codeAs400)) classes.push(m);
      else st.inchanges++;
    }
    if (!BASELINE) {
      const crees = await creerSeulement(st, 'clients', nouveaux);
      if (!DRY) for (const r of (await R.pg.query('SELECT id, "codeAs400" c FROM clients WHERE id = ANY($1::uuid[])', [[...crees]])).rows) R.ctx.client.set(r.c, r.id);
      for (const m of classes) {
        exemple(st, 'classe reprise', `${m.codeAs400} -> ${m.niveauClass}`);
        if (DRY) { st.misAJour++; continue; }
        // garde d'écriture : seulement si la classe est toujours vide (le nouveau CRM fait foi)
        const r = await R.pg.query(`UPDATE clients SET "niveauClass" = $2::"NiveauClass", "updatedAt" = (clock_timestamp() AT TIME ZONE 'UTC') WHERE "codeAs400" = $1 AND "niveauClass" IS NULL`, [m.codeAs400, m.niveauClass]);
        st.misAJour += r.rowCount;
      }
    }
  }
  if (BASELINE) return;

  // Satellites (créés côté ancien CRM par les promoteurs) : notes, contacts, périodicités.
  const perMap = new Map((await R.pg.query('SELECT id, code FROM periodicites')).rows.map((r) => [r.code, r.id]));
  const sn = tableStat('clients', 'client_notes'); sn._nom = 'client_notes';
  for await (const rows of lire('ref_client_remarque', `deleted = 0 AND ${modifSql}`, [cur])) {
    sn.lus += rows.length;
    const items = [];
    for (const r of rows) { const m = M.mapNote(r, R.ctx); if (m._skip) ignorer(sn, m._skip); else items.push({ row: m, label: `note ${r.id}` }); }
    await creerSeulement(sn, 'client_notes', items);
  }
  const sc = tableStat('clients', 'client_contacts'); sc._nom = 'client_contacts';
  for await (const rows of lire('ref_client_contact', 'deleted = 0')) { // pas d'horodatage côté source : relu en entier, création seule
    sc.lus += rows.length;
    const items = [];
    for (const r of rows) { const m = M.mapContact(r, R.ctx); if (m._skip) ignorer(sc, m._skip); else items.push({ row: m, label: `contact ${r.id}` }); }
    await creerSeulement(sc, 'client_contacts', items);
  }
  const sp = tableStat('clients', 'client_periodicites'); sp._nom = 'client_periodicites';
  for await (const rows of lire('ref_client_periodicite', modifSql, [cur])) {
    sp.lus += rows.length;
    const items = [];
    for (const r of rows) {
      const m = M.mapPeriodicite(r, R.ctx, perMap);
      if (m._skip) { ignorer(sp, m._skip); continue; }
      m.deletedAt = r.deleted ? ts(r.date_modification) ?? new Date() : null;
      items.push(item(m, srcDe(r), r, `périodicité ${r.id}`));
    }
    await synchroniser(sp, 'client_periodicites', items);
  }
};

/** Planning : récurrences, occurrences, tournées types. */
domaines.planning = async (d, cur) => {
  const pl = tableStat('planning', 'plannifications'); pl._nom = 'plannifications';
  for await (const rows of lire('plannification', modifSql, [cur])) {
    pl.lus += rows.length;
    const items = [];
    for (const r of rows) { const m = M.mapPlannification(r, R.ctx); if (m._skip) ignorer(pl, m._skip); else items.push(item(m, srcDe(r), r, `plannification ${r.id}`)); }
    await synchroniser(pl, 'plannifications', items);
  }
  const pg = tableStat('planning', 'plannings'); pg._nom = 'plannings';
  for await (const rows of lire('planning', modifSql, [cur])) {
    pg.lus += rows.length;
    const candidats = rows.map((r) => M.plannificationIdDe(r.id_plannification)).filter(Boolean);
    const connues = new Set(candidats.length ? (await R.pg.query('SELECT id FROM plannifications WHERE id = ANY($1::uuid[])', [candidats])).rows.map((x) => x.id) : []);
    const items = [];
    for (const r of rows) {
      const pid = M.plannificationIdDe(r.id_plannification);
      const m = M.mapPlanning(r, R.ctx, pid && connues.has(pid) ? pid : null);
      if (m._skip) ignorer(pg, m._skip); else items.push(item(m, srcDe(r), r, `planning ${r.id} (${String(r.date_passage).slice(0, 10)})`));
    }
    await synchroniser(pg, 'plannings', items);
  }
  const tr = tableStat('planning', 'tournees'); tr._nom = 'tournees';
  for await (const rows of lire('tournee', modifSql, [cur])) {
    tr.lus += rows.length;
    const items = [];
    for (const r of rows) { const m = M.mapTournee(r, R.ctx); if (m._skip) ignorer(tr, m._skip); else items.push(item(m, srcDe(r), r, `tournée ${r.id}`)); }
    await synchroniser(tr, 'tournees', items);
  }
};

/** Visites + satellites (DN, photos de moins de 3 ans, étapes, promos) + lien « visite liée ». */
domaines.visites = async (d, cur) => {
  const st = tableStat('visites', 'visites'); st._nom = 'visites';
  const apkVus = new Set();
  for await (const rows of lire('visite', modifSql, [cur])) {
    st.lus += rows.length;
    const apks = [...new Set(rows.map((v) => s(v.id_visite)).filter(Boolean))];
    const prises = new Map(apks.length ? (await R.pg.query('SELECT "idApk" a, id FROM visites WHERE "idApk" = ANY($1)', [apks])).rows.map((x) => [x.a, x.id]) : []);
    const items = [], liens = [];
    for (const v of rows) {
      const apk = s(v.id_visite);
      const id = M.visiteId(v.id);
      // idApk déjà porté par une AUTRE visite (créée côté nouveau CRM) ou déjà vu dans ce passage : visite gardée sans idApk
      const idApk = apk && !apkVus.has(apk) && (!prises.has(apk) || prises.get(apk) === id) ? apk : null;
      if (apk && !idApk) ignorer(st, 'idApk déjà porté par une autre visite (visite reprise sans idApk)');
      const m = M.mapVisite(v, R.ctx, idApk);
      if (m._skip) { ignorer(st, m._skip); if (/introuvable/.test(m._skip)) retenir('visites', srcDe(v)); continue; }
      if (idApk) apkVus.add(idApk);
      if (s(v.id_visite_linked)) liens.push([id, s(v.id_visite_linked)]);
      items.push(item(m, srcDe(v), v, `visite ${v.id} (${String(v.date_creation).slice(0, 16)})`));
    }
    const ecrits = await synchroniser(st, 'visites', items);
    if (BASELINE || !liens.length) continue;
    // visite liée (ex-id_visite_linked) : seulement pour les visites que la synchro vient d'écrire
    const cibles = new Map((await R.pg.query('SELECT "idApk" a, id FROM visites WHERE "idApk" = ANY($1)', [liens.map((l) => l[1])])).rows.map((x) => [x.a, x.id]));
    for (const [id, apk] of liens) {
      const cible = cibles.get(apk);
      if (!ecrits.has(id)) continue;
      if (!cible) { ignorer(st, 'visite liée introuvable'); continue; }
      if (!DRY) await R.pg.query('UPDATE visites SET "visiteLieeId" = $2 WHERE id = $1 AND "visiteLieeId" IS DISTINCT FROM $2', [id, cible]);
    }
  }
  if (BASELINE) return;

  // Satellites : visites écrites OU récentes (fenêtre glissante, pour les photos/étapes qui arrivent après la visite).
  const fenetre = moinsMinutes(R.borne, 48 * 60);
  const depuis = cur < fenetre ? cur : fenetre;
  const sd = { dn: tableStat('visites', 'visite_dns'), ph: tableStat('visites', 'visite_photos'), stp: tableStat('visites', 'visite_steps'), pr: tableStat('visites', 'visite_promos') };
  sd.dn._nom = 'visite_dns'; sd.ph._nom = 'visite_photos'; sd.stp._nom = 'visite_steps'; sd.pr._nom = 'visite_promos';
  for await (const vrows of lire('visite', modifSql, [depuis], 'id')) {
    const legacyIds = vrows.map((v) => v.id);
    const uuids = legacyIds.map(M.visiteId);
    const ok = new Set((await R.pg.query('SELECT id FROM visites WHERE id = ANY($1::uuid[])', [uuids])).rows.map((x) => x.id));
    if (DRY) for (const u of uuids) ok.add(u); // visite qui serait créée par ce passage : ses satellites aussi
    const parIn = async (table, where) => q(`SELECT * FROM \`${table}\` WHERE id_visite IN (${legacyIds.map(() => '?').join(',')}) ${where}`, legacyIds);
    const lot = async (stt, table, source, mapper) => {
      const items = [];
      for (const r of await parIn(source.table, source.where ?? '')) { stt.lus++; const m = mapper(r); if (m._skip) ignorer(stt, m._skip); else items.push({ row: m, label: `${source.table} ${r.id}` }); }
      await creerSeulement(stt, table, items);
    };
    await lot(sd.dn, 'visite_dns', { table: 'visite_dn', where: 'AND deleted = 0' }, (r) => M.mapVisiteDn(r, ok));
    await lot(sd.ph, 'visite_photos', { table: 'visite_photo', where: 'AND date_creation >= NOW() - INTERVAL 3 YEAR' }, (r) => M.mapVisitePhoto(r, ok));
    await lot(sd.stp, 'visite_steps', { table: 'visite_step' }, (r) => M.mapVisiteStep(r, ok));
    await lot(sd.pr, 'visite_promos', { table: 'visite_promo' }, (r) => M.mapVisitePromo(r, R.ctx, ok));
  }
};

/** Commandes mobiles de l'ancien CRM (+ lignes) ; commandes ERP : création des numéros absents seulement. */
domaines.commandes = async (d, cur) => {
  const st = tableStat('commandes', 'commandes_apk'); st._nom = 'commandes_apk';
  const sl = tableStat('commandes', 'commande_apk_lignes'); sl._nom = 'commande_apk_lignes';
  for await (const rows of lire('commande_apk', `deleted = 0 AND ${modifSql}`, [cur])) {
    st.lus += rows.length;
    const items = [], legacyOk = [];
    for (const r of rows) {
      const m = M.mapCommandeApk(r, R.ctx);
      if (m._skip) { ignorer(st, m._skip); if (/introuvable/.test(m._skip)) retenir('commandes', srcDe(r)); continue; }
      legacyOk.push(r.id);
      items.push(item(m, srcDe(r), r, `commande ${r.id}`));
    }
    // Lignes lues AVANT l'écriture : une commande dont un article est encore inconnu n'est PAS synchronisée (ni créée,
    // ni marquée) et sera rejouée au passage suivant, quand l'article existera (curseur retenu, voir `retenir`).
    let lignesSrc = [];
    if (!BASELINE && items.length) {
      const cles = items.map((i) => i.row.idCommandeApk);
      lignesSrc = await q(`SELECT * FROM commande_apk_produits WHERE id_commande_apk IN (${cles.map(() => '?').join(',')}) ORDER BY id`, cles);
      const incompletes = new Set(lignesSrc.filter((l) => !R.ctx.article.get(s(l.id_produit))).map((l) => String(l.id_commande_apk)));
      if (incompletes.size) {
        for (const i of items) if (incompletes.has(i.row.idCommandeApk)) {
          ignorer(st, 'article inconnu sur une ligne : commande retenue, rejouée au passage suivant');
          exemple(st, 'retenues (article inconnu)', i.label);
          retenir('commandes', i.src);
        }
        for (let k = items.length - 1; k >= 0; k--) if (incompletes.has(items[k].row.idCommandeApk)) items.splice(k, 1);
        lignesSrc = lignesSrc.filter((l) => !incompletes.has(String(l.id_commande_apk)));
      }
    }
    // Un idCommandeApk déjà pris par une commande du nouveau CRM (id différent) est refusé par la clé unique : conflit ignoré.
    const ecrits = await synchroniser(st, 'commandes_apk', items);
    if (BASELINE || !items.length) continue;
    // Lignes : seulement des commandes que la synchro a écrites (créées ou mises à jour) — jamais celles du nouveau CRM.
    const idParLegacy = new Map(items.filter((i) => ecrits.has(i.row.id)).map((i) => [i.row.idCommandeApk, i.row.id]));
    if (!idParLegacy.size) continue;
    const lignes = lignesSrc.filter((l) => idParLegacy.has(String(l.id_commande_apk)));
    sl.lus += lignes.length;
    const ordre = new Map();
    const itemsL = [];
    for (const r of lignes) {
      const cid = idParLegacy.get(String(r.id_commande_apk));
      const n = (ordre.get(r.id_commande_apk) ?? 0) + 1;
      const m = M.mapCommandeApkLigne(r, R.ctx, cid, n);
      if (m._skip) { ignorer(sl, m._skip); continue; }
      ordre.set(r.id_commande_apk, n);
      itemsL.push({ row: m, label: `ligne ${r.id}` });
    }
    if (!DRY && idParLegacy.size) {
      // Les lignes d'une commande mise à jour sont remplacées (le détail de la source fait foi pour une commande non touchée).
      await R.pg.query('DELETE FROM commande_apk_lignes WHERE "commandeApkId" = ANY($1::uuid[])', [[...idParLegacy.values()]]);
    }
    await creerSeulement(sl, 'commande_apk_lignes', itemsL);
  }
  if (BASELINE) return;

  // Commandes ERP (commandes_as400) : l'import Minos du nouveau CRM en est propriétaire ; on ne crée que les numéros absents.
  const ce = tableStat('commandes', 'commandes'); ce._nom = 'commandes';
  const cl = tableStat('commandes', 'commande_lignes'); cl._nom = 'commande_lignes';
  const [{ maxId }] = await q('SELECT MAX(id) maxId FROM commandes_as400');
  let dernier = R.curseurs.has('commandes_erp') ? Number(R.curseurs.get('commandes_erp').curseur) : NaN;
  if (!Number.isFinite(dernier)) {
    const [r0] = await q('SELECT MIN(id) m FROM commandes_as400 WHERE id > ? AND date_creation >= ?', [Math.max(0, maxId - 1500000), cur]);
    dernier = r0?.m ? r0.m - 1 : maxId;
  }
  d.commandesErp = { depuisId: dernier, jusquaId: maxId };
  for (let debut = dernier; debut < maxId; debut += 20000) {
    const fin = Math.min(maxId, debut + 20000);
    const numeros = (await q('SELECT DISTINCT numero FROM commandes_as400 WHERE id > ? AND id <= ?', [debut, fin])).map((r) => s(r.numero)).filter(Boolean);
    ce.lus += numeros.length;
    if (!numeros.length) continue;
    for (let i = 0; i < numeros.length; i += 500) {
      const nums = numeros.slice(i, i + 500);
      const existants = new Set((await R.pg.query('SELECT numero FROM commandes WHERE numero = ANY($1)', [nums])).rows.map((r) => r.numero));
      const absents = nums.filter((n) => !existants.has(n));
      if (existants.size) ignorer(ce, 'déjà présente (import Minos)', existants.size);
      if (!absents.length) continue;
      const marques = absents.map(() => '?').join(',');
      const heads = await q(`SELECT a.*, g.ck FROM commandes_as400 a JOIN (SELECT numero, MIN(id) mid, MAX(CONCAT(checky, checkm, checkd)) ck FROM commandes_as400 WHERE numero IN (${marques}) GROUP BY numero) g ON g.mid = a.id`, absents);
      const entetes = heads.map((h) => ({ row: M.mapCommandeEntete(h, R.ctx), label: `commande ${h.numero}` }));
      const crees = await creerSeulement(ce, 'commandes', entetes);
      const idParNumero = new Map(entetes.filter((e) => crees.has(e.row.id)).map((e) => [e.row.numero, e.row.id]));
      if (!idParNumero.size) continue;
      const lignes = await q(`SELECT * FROM commandes_as400 WHERE numero IN (${[...idParNumero.keys()].map(() => '?').join(',')})`, [...idParNumero.keys()]);
      cl.lus += lignes.length;
      const itemsL = [];
      for (const r of lignes) { const m = M.mapCommandeLigne(r, R.ctx, idParNumero.get(s(r.numero))); if (m._skip) ignorer(cl, m._skip); else itemsL.push({ row: m, label: `${r.numero}/${r.no_ligne}` }); }
      await creerSeulement(cl, 'commande_lignes', itemsL);
    }
  }
  d.curseurSupplementaire = { domaine: 'commandes_erp', valeur: String(maxId) };
};

/** Prospects (absents de l'import unique) : création, mise à jour des lignes non modifiées dans le nouveau CRM. */
domaines.prospects = async (d, cur) => {
  const st = tableStat('prospects', 'prospects'); st._nom = 'prospects';
  const liés = new Set((await R.pg.query('SELECT "clientId" c FROM prospects WHERE "clientId" IS NOT NULL')).rows.map((r) => r.c));
  const apkPris = new Map((await R.pg.query('SELECT "idApk" a, id FROM prospects WHERE "idApk" IS NOT NULL')).rows.map((r) => [r.a, r.id]));
  for await (const rows of lire('prospect', modifSql, [cur])) {
    st.lus += rows.length;
    const items = [];
    for (const r of rows) {
      const m = M.mapProspect(r, R.ctx, liés);
      if (m._skip) { ignorer(st, m._skip); continue; }
      if (m.idApk && apkPris.has(m.idApk) && apkPris.get(m.idApk) !== m.id) { ignorer(st, 'idApk déjà porté par un prospect du nouveau CRM'); continue; }
      items.push(item(m, srcDe(r), r, `prospect ${r.id} (${m.enseigne})`));
    }
    await synchroniser(st, 'prospects', items);
  }
};

domaines.news = async (d, cur) => {
  const st = tableStat('news', 'news'); st._nom = 'news';
  for await (const rows of lire('news', modifSql, [cur])) {
    st.lus += rows.length;
    const items = [];
    for (const r of rows) {
      const m = M.mapNews(r, R.ctx);
      if (m._skip) { ignorer(st, m._skip); continue; }
      items.push(item(m, srcDe(r), r, `news ${r.id} (${m.titre})`));
    }
    await synchroniser(st, 'news', items);
  }
};

// ---------------------------------------------------------------- orchestration
async function executerDomaine(nom) {
  const t0 = Date.now();
  const d = (R.rapport.domaines[nom] = { tables: {} });
  log(`== ${nom}`);
  try {
    const cur = nom === 'utilisateurs' ? null : curseurDe(nom);
    d.curseurAvant = cur;
    if (!DRY) await R.pg.query('BEGIN');
    await domaines[nom](d, cur);
    let apres = moinsMinutes(R.borne, CHEVAUCHEMENT_MIN);
    const ret = R.retenues.get(nom);
    if (ret?.min && !BASELINE) {
      // Curseur retenu : les lignes sautées (rejouables) seront relues au prochain passage.
      const plafond = moinsMinutes(ret.min, 1);
      if (plafond < apres) apres = plafond;
      d.curseurRetenu = { lignesRejouables: ret.n, depuis: ret.min };
    }
    if (ret?.abandonnes) d.rejouablesAbandonnes = ret.abandonnes;
    d.curseurApres = nom === 'utilisateurs' ? null : apres;
    if (!DRY && !BASELINE && nom !== 'utilisateurs') {
      const sauver = async (domaine, valeur) => R.pg.query(`INSERT INTO ${CURSEURS} (domaine, curseur, derniere_modif_source) VALUES ($1,$2,$3)
        ON CONFLICT (domaine) DO UPDATE SET curseur = EXCLUDED.curseur, derniere_modif_source = EXCLUDED.derniere_modif_source, mis_a_jour_le = (now() AT TIME ZONE 'UTC')`, [domaine, valeur, R.derniereActivite]);
      await sauver(nom, apres);
      if (d.curseurSupplementaire) await sauver(d.curseurSupplementaire.domaine, d.curseurSupplementaire.valeur);
    }
    if (!DRY) await R.pg.query('COMMIT');
  } catch (e) {
    if (!DRY) await R.pg.query('ROLLBACK').catch(() => {});
    d.erreur = propre(e.message);
    R.erreurs.push(`${nom} : ${d.erreur}`);
    log(`   ERREUR ${nom} : ${d.erreur} (domaine annulé, aucune écriture conservée)`);
  }
  d.dureeMs = Date.now() - t0;
  // Lignes sautées car une référence est introuvable (client, promoteur, article, commande, visite…) : comptées par domaine.
  const rejouables = {};
  for (const [t, v] of Object.entries(d.tables)) {
    const n = Object.entries(v.ignores).filter(([k]) => /introuvable|inconnu/.test(k)).reduce((a, [, c]) => a + c, 0);
    if (n) rejouables[t] = n;
  }
  d.ignoresRejouables = rejouables;
  const totalRej = Object.values(rejouables).reduce((a, b) => a + b, 0);
  if (totalRej || d.rejouablesAbandonnes) {
    log(`   AVERTISSEMENT ${nom} : ${totalRej} ligne(s) sautée(s) (référence introuvable) ${JSON.stringify(rejouables)}`
      + (d.curseurRetenu ? ` ; curseur retenu à ${d.curseurRetenu.depuis} (${d.curseurRetenu.lignesRejouables} ligne(s) rejouées au prochain passage)` : ' ; non rejouées automatiquement')
      + (d.rejouablesAbandonnes ? ` ; ${d.rejouablesAbandonnes} trop ancienne(s) (> ${RETENUE_MAX_JOURS} j), abandonnée(s)` : ''));
  }
  for (const [t, v] of Object.entries(d.tables)) {
    delete v._nom;
    const parts = [`lus ${v.lus}`, `créées ${v.crees}`, `mises à jour ${v.misAJour}`, `inchangées ${v.inchanges}`, `protégées ${v.protegees}`];
    const ig = Object.entries(v.ignores).map(([k, n]) => `${k}: ${n}`).join(' ; ');
    log(`   ${t.padEnd(22)} ${parts.join(' · ')}${ig ? ` · ignorées { ${ig} }` : ''}`);
  }
}

function sauverEtat(rapport) {
  const precedent = (() => { try { return JSON.parse(fs.readFileSync(ETAT, 'utf8')); } catch { return {}; } })();
  const total = { lus: 0, crees: 0, misAJour: 0, protegees: 0 };
  for (const d of Object.values(rapport.domaines)) for (const t of Object.values(d.tables)) { total.lus += t.lus; total.crees += t.crees; total.misAJour += t.misAJour; total.protegees += t.protegees; }
  rapport.total = total;
  const etat = {
    version: 1,
    dernierPassage: rapport,
    dernierSucces: rapport.statut === 'ok' ? rapport : precedent.dernierSucces ?? null,
    historique: [...(precedent.historique ?? []), { debut: rapport.debut, fin: rapport.fin, statut: rapport.statut, dureeMs: rapport.dureeMs, source: rapport.source, ...total }].slice(-96),
  };
  fs.mkdirSync(path.dirname(ETAT), { recursive: true });
  fs.writeFileSync(`${ETAT}.tmp`, JSON.stringify(etat, null, 2));
  fs.renameSync(`${ETAT}.tmp`, ETAT);
}

async function main() {
  const debut = new Date();
  const t0 = Date.now();
  const voulus = opt.domaines && opt.domaines !== true ? String(opt.domaines).split(',') : DOMAINES;
  for (const v of voulus) if (!DOMAINES.includes(v)) throw new Error(`domaine inconnu : ${v} (${DOMAINES.join(', ')})`);
  const mode = DRY ? 'SIMULATION (aucune écriture)' : BASELINE ? 'BASELINE (marqueurs seulement)' : 'écriture';
  log(`=== synchro ancien CRM -> nouveau CRM · source ${SOURCE} · cible ${PG_BASE} · ${mode} · domaines ${voulus.join(',')}`);
  let code = 0;
  let statut = 'ok';
  try {
    if (BASELINE && !CUTOFF) throw new Error('--baseline exige --import-cutoff="AAAA-MM-JJ HH:MM:SS" (UTC, date du dernier import dans le nouveau CRM)');
    await ouvrirCible();
    await ouvrirSource();
    await verifierSource(voulus);
    await chargerCtx();
    for (const nom of DOMAINES.filter((n) => voulus.includes(n))) {
      if (BASELINE && nom === 'utilisateurs') continue; // la baseline ne pose que des marqueurs, jamais de données
      await executerDomaine(nom);
      if (!DRY) await chargerCtx(); // références à jour pour le domaine suivant (utilisateurs / clients créés…)
    }
    if (!DRY && !BASELINE && R.marqueursOk && !R.erreurs.length) {
      await R.pg.query(`INSERT INTO ${CURSEURS} (domaine, curseur, derniere_modif_source) VALUES ('_source', $1, $2)
        ON CONFLICT (domaine) DO UPDATE SET curseur = EXCLUDED.curseur, derniere_modif_source = EXCLUDED.derniere_modif_source, mis_a_jour_le = (now() AT TIME ZONE 'UTC')`, [R.borne, R.derniereActivite]);
    }
    if (R.erreurs.length) { statut = 'partiel'; code = 1; }
  } catch (e) {
    const source = e instanceof ErreurSource;
    statut = source ? 'source-indisponible' : 'erreur';
    code = source ? 2 : 3;
    R.erreurs.push(propre(e.message));
    log(`ECHEC ${source ? '(source indisponible ou périmée, RIEN n\'a été écrit)' : ''} : ${propre(e.message)}`);
  }
  const rapport = {
    debut: iso(debut), fin: iso(new Date()), dureeMs: Date.now() - t0, source: SOURCE, cible: PG_BASE,
    mode: DRY ? 'dry-run' : BASELINE ? 'baseline' : 'ecriture', statut, erreurs: R.erreurs, preflight: R.rapport.preflight, domaines: R.rapport.domaines,
    ignoresRejouables: Object.fromEntries(Object.entries(R.rapport.domaines).filter(([, v]) => v.ignoresRejouables && Object.keys(v.ignoresRejouables).length).map(([k, v]) => [k, v.ignoresRejouables])),
  };
  if (!DRY || opt.etat) { try { sauverEtat(rapport); } catch (e) { log(`état non écrit : ${e.message}`); } }
  if (DRY) {
    log('--- Exemples (simulation)');
    for (const [cle, l] of R.exemples) log(`   ${cle} : ${l.join(' | ')}`);
    console.log(JSON.stringify({ statut, erreurs: R.erreurs, domaines: Object.fromEntries(Object.entries(rapport.domaines).map(([k, v]) => [k, v.tables])) }, null, 2));
  }
  log(`=== terminé : ${statut} en ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  try { if (R.my) await R.my.end(); if (R.pg) await R.pg.end(); } catch { /* fermeture */ }
  process.exit(code);
}
main().catch((e) => { console.error(propre(e.stack ?? e.message)); process.exit(3); });
