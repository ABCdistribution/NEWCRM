#!/usr/bin/env node
/**
 * Migration de l'ancien CRM (MySQL « gescom », copie de staging) vers le nouveau schéma Prisma (Postgres).
 *
 *   node scripts/migrate-legacy/index.cjs [étape ...]      (depuis packages/database)
 *   node scripts/migrate-legacy/index.cjs --list
 *
 * - Source : MySQL de staging (db-mysql-staging, 127.0.0.1:3307) — jamais la prod.
 * - Cible  : Postgres `db` (127.0.0.1:5432).
 * - Relançable : ids = UUID v5 déterministes dérivés des clés legacy + ON CONFLICT DO UPDATE.
 *   Les entités à clé métier (users.username, clients.codeAs400, articles.codeAs400, secteurs/regions.code)
 *   sont rattachées à l'existant (import AS400, AD) au lieu d'être dupliquées.
 * - Les lignes dont une référence est introuvable (client/user/article absent) sont ignorées et comptées
 *   dans le rapport final.
 */
const path = require('node:path');
const mysql = require('mysql2/promise');
const { Client: PgClient } = require('pg');
require('dotenv').config({ path: path.resolve(__dirname, '../../../../.env'), quiet: true });

const env = process.env;
// Correspondance legacy -> Prisma (uuid5, repli idRepr, etc.) : module partagé avec la synchro incrémentale.
const M = require('./mappers.cjs');
const { uuid5, s, ts, int } = M;

// ---------------------------------------------------------------- utilitaires
const report = {}; // étape -> { lus, ecrits, ignores: { motif: n } }
const stat = (step) => (report[step] ??= { lus: 0, ecrits: 0, ignores: {} });
const skip = (step, why) => {
  const r = stat(step);
  r.ignores[why] = (r.ignores[why] || 0) + 1;
};

let my; // mysql source
let pg; // postgres cible

const q = async (sql, params) => (await my.query(sql, params))[0];

/** Parcourt une table legacy par paquets (clé primaire croissante). */
async function* batches(table, { size = 20000, where = '1=1', cols = '*' } = {}) {
  let last = 0;
  for (;;) {
    const rows = await q(`SELECT ${cols} FROM \`${table}\` WHERE id > ? AND ${where} ORDER BY id LIMIT ${size}`, [last]);
    if (!rows.length) return;
    last = rows[rows.length - 1].id;
    yield rows;
  }
}

/** INSERT multi-lignes ... ON CONFLICT (conflict) DO UPDATE. */
async function upsert(table, cols, rows, conflict = ['id'], { returning } = {}) {
  if (!rows.length) return [];
  const q2 = (c) => `"${c}"`;
  const upd = cols.filter((c) => !conflict.includes(c));
  const per = Math.max(1, Math.floor(60000 / cols.length));
  const out = [];
  for (let i = 0; i < rows.length; i += per) {
    const chunk = rows.slice(i, i + per);
    const params = [];
    const values = chunk
      .map((r) => `(${cols.map((c) => { params.push(r[c] ?? null); return `$${params.length}`; }).join(',')})`)
      .join(',');
    const sql =
      `INSERT INTO "${table}" (${cols.map(q2).join(',')}) VALUES ${values} ` +
      `ON CONFLICT (${conflict.map(q2).join(',')}) ` +
      (upd.length ? `DO UPDATE SET ${upd.map((c) => `${q2(c)}=EXCLUDED.${q2(c)}`).join(',')}` : 'DO NOTHING') +
      (returning ? ` RETURNING ${returning}` : '');
    const res = await pg.query(sql, params);
    if (returning) out.push(...res.rows);
  }
  return out;
}

// ---------------------------------------------------------------- contexte partagé (maps legacy -> uuid)
const ctx = { userById: new Map(), userByRepr: new Map(), userByLogin: new Map(), client: new Map(), article: new Map(), secteur: new Map(), region: new Map() };

async function loadMaps() {
  for (const r of (await pg.query('SELECT id, "codeAs400" c FROM clients')).rows) ctx.client.set(r.c, r.id);
  for (const r of (await pg.query('SELECT id, "codeAs400" c FROM articles')).rows) ctx.article.set(r.c, r.id);
  for (const r of (await pg.query('SELECT id, code FROM secteurs')).rows) ctx.secteur.set(r.code, r.id);
  for (const r of (await pg.query('SELECT id, code FROM regions')).rows) ctx.region.set(r.code, r.id);
  // users : table legacy -> uuid via le login (clé de rapprochement) ; id_repr par le code représentant.
  const pgUsers = new Map((await pg.query('SELECT id, lower(username) u FROM users')).rows.map((r) => [r.u, r.id]));
  ctx.userByLogin = pgUsers;
  for (const u of await q('SELECT id, login, id_repr FROM `user`')) {
    const id = pgUsers.get(String(u.login).toLowerCase());
    if (!id) continue;
    ctx.userById.set(u.id, id);
    if (s(u.id_repr)) ctx.userByRepr.set(s(u.id_repr), id);
  }
}

// ---------------------------------------------------------------- étapes
const steps = {};

/** Régions, secteurs (rattachement par code). */
steps.structure = async () => {
  const st = stat('structure');
  const regions = await q('SELECT * FROM ref_region WHERE deleted = 0');
  st.lus += regions.length;
  await upsert(
    'regions',
    ['id', 'code', 'nom', 'createdAt', 'updatedAt'],
    regions.map((r) => ({ id: uuid5(`region:${r.id_as400}`), code: s(r.id_as400), nom: s(r.libelle) ?? s(r.id_as400), createdAt: ts(r.date_creation) ?? new Date(), updatedAt: ts(r.date_modification) ?? new Date() })),
    ['code'],
  );
  ctx.region.clear();
  for (const r of (await pg.query('SELECT id, code FROM regions')).rows) ctx.region.set(r.code, r.id);
  const regionByLegacyId = new Map(regions.map((r) => [r.id, ctx.region.get(s(r.id_as400))]));

  const secteurs = await q('SELECT * FROM ref_secteur WHERE deleted = 0');
  st.lus += secteurs.length;
  await upsert(
    'secteurs',
    ['id', 'code', 'nom', 'regionId', 'createdAt', 'updatedAt'],
    secteurs.map((r) => ({ id: uuid5(`secteur:${r.id_as400}`), code: s(r.id_as400), nom: s(r.libelle) ?? s(r.id_as400), regionId: regionByLegacyId.get(r.id_region) ?? null, createdAt: ts(r.date_creation) ?? new Date(), updatedAt: ts(r.date_modification) ?? new Date() })),
    ['code'],
  );
  ctx.secteur.clear();
  for (const r of (await pg.query('SELECT id, code FROM secteurs')).rows) ctx.secteur.set(r.code, r.id);
  st.ecrits += regions.length + secteurs.length;
};

/** Utilisateurs : rapprochés par login (AD) ; créés s'ils n'existent pas. */
steps.users = async () => {
  const st = stat('users');
  const legacy = await q('SELECT id, id_profile, login, mail, displayname, name, givenname, poste, secteur, id_repr, actif, deleted, sync FROM `user`');
  st.lus = legacy.length;
  const existing = (await pg.query('SELECT id, lower(username) u, lower(email) e, "idRepr" r FROM users')).rows;
  const byLogin = new Map(existing.map((r) => [r.u, r]));
  const usedEmail = new Set(existing.map((r) => r.e).filter(Boolean));
  const usedRepr = new Set(existing.map((r) => r.r).filter(Boolean));

  const toInsert = [];
  const toFill = [];
  for (const u of legacy) {
    const login = s(u.login)?.toLowerCase();
    if (!login) { skip('users', 'login vide'); continue; }
    const repr = s(u.id_repr);
    const found = byLogin.get(login);
    if (found) {
      if (repr && !found.r && !usedRepr.has(repr)) { usedRepr.add(repr); toFill.push({ id: found.id, repr, poste: s(u.poste) }); }
      continue;
    }
    const row = M.mapUserNouveau(u, ctx, { email: usedEmail, repr: usedRepr });
    if (row.email) usedEmail.add(row.email);
    if (row.idRepr) usedRepr.add(row.idRepr);
    toInsert.push(row);
  }
  await upsert('users', M.USER_COLS, toInsert, ['username']);
  for (const f of toFill) await pg.query('UPDATE users SET "idRepr"=$2, poste=COALESCE(poste,$3) WHERE id=$1', [f.id, f.repr, f.poste]);
  st.ecrits = toInsert.length + toFill.length;
  await loadMaps();

  // Hiérarchie DR -> équipe (ex-table `hierarchie`).
  let h = 0;
  for (const r of await q('SELECT id_dr, id_repr FROM hierarchie')) {
    const dr = ctx.userByRepr.get(s(r.id_dr));
    const m = ctx.userByRepr.get(s(r.id_repr));
    if (dr && m && dr !== m) { await pg.query('UPDATE users SET "directeurId"=$1 WHERE id=$2 AND "directeurId" IS NULL', [dr, m]); h++; } else skip('users', 'hiérarchie non résolue');
  }
  // Secteur géré par un chef de secteur (ex-user_secteur).
  for (const r of await q('SELECT s.id_as400 code, us.id_as400_user uid FROM user_secteur us JOIN ref_secteur s ON s.id = us.id_as400_secteur')) {
    const u = ctx.userById.get(r.uid);
    const sec = ctx.secteur.get(s(r.code));
    if (u && sec) await pg.query('UPDATE secteurs SET "managerId"=$1 WHERE id=$2 AND "managerId" IS NULL', [u, sec]); else skip('users', 'secteur géré non résolu');
  }
  st.hierarchie = h;
};

/** Clients absents du Postgres (l'import AS400 les alimente normalement) + centrales. */
steps.clients = async () => {
  const st = stat('clients');
  await loadMaps();
  const miss = [];
  for await (const rows of batches('ref_client', { where: 'deleted = 0' })) {
    st.lus += rows.length;
    for (const c of rows) {
      const row = M.mapClient(c, ctx);
      if (row._skip) { skip('clients', row._skip); continue; }
      if (ctx.client.has(row.codeAs400)) continue;
      miss.push(row);
    }
  }
  await upsert('clients', Object.keys(miss[0] ?? { id: 1 }), miss, ['codeAs400']);
  st.ecrits = miss.length;
  await loadMaps();
};

/** Périodicités, contacts, notes terrain. */
steps.satellites = async () => {
  await loadMaps();
  // nomenclature
  const per = await q('SELECT * FROM periodicite WHERE deleted = 0');
  const perMap = new Map();
  await upsert('periodicites', ['id', 'code', 'libelle', 'actif'], per.map((p) => { const id = uuid5(`periodicite:${p.id}`); perMap.set(p.id, id); return { id, code: p.id, libelle: s(p.libelle) ?? String(p.id), actif: true }; }), ['code']);
  for (const r of (await pg.query('SELECT id, code FROM periodicites')).rows) perMap.set(r.code, r.id);

  // Conversion + écriture d'une table satellite : lit `rows`, ignore (et compte) les lignes sans référence.
  const importer = async (nom, table, cols, rows, mapper) => {
    const st = stat(nom);
    const out = [];
    for (const r of rows) {
      st.lus++;
      const m = mapper(r);
      if (m._skip) { skip(nom, m._skip); continue; }
      out.push(m);
    }
    await upsert(table, cols, out);
    st.ecrits = out.length;
  };
  await importer('periodicites', 'client_periodicites', ['id', 'clientId', 'periodiciteId', 'affecteParId', 'createdAt', 'updatedAt'],
    await q('SELECT * FROM ref_client_periodicite WHERE deleted = 0'), (r) => M.mapPeriodicite(r, ctx, perMap));
  await importer('contacts', 'client_contacts', ['id', 'clientId', 'prenom', 'nom', 'poste', 'typePoste', 'fixe', 'portable', 'mail', 'creeParId', 'createdAt', 'updatedAt'],
    await q('SELECT * FROM ref_client_contact WHERE deleted = 0'), (r) => M.mapContact(r, ctx));
  await importer('notes', 'client_notes', ['id', 'clientId', 'remarque', 'idApk', 'auteurId', 'createdAt', 'updatedAt'],
    await q('SELECT * FROM ref_client_remarque WHERE deleted = 0'), (r) => M.mapNote(r, ctx));
};

/** Visites + DN, photos (métadonnées), étapes, promos vues. */
steps.visites = async () => {
  await loadMaps();
  const st = stat('visites');
  const visiteId = M.visiteId;
  const seenApk = new Set();
  const linked = []; // [id legacy, id_visite_linked]
  const apkToId = new Map();
  for await (const rows of batches('visite')) {
    st.lus += rows.length;
    const out = [];
    for (const v of rows) {
      const apk = s(v.id_visite);
      const idApk = apk && !seenApk.has(apk) ? apk : null;
      const m = M.mapVisite(v, ctx, idApk);
      if (m._skip) { skip('visites', m._skip); continue; }
      if (idApk) { seenApk.add(idApk); apkToId.set(idApk, visiteId(v.id)); }
      if (s(v.id_visite_linked)) linked.push([visiteId(v.id), s(v.id_visite_linked)]);
      out.push(m);
    }
    await upsert('visites', Object.keys(out[0] ?? { id: 1 }), out);
    st.ecrits += out.length;
  }
  for (const [id, apk] of linked) {
    const target = apkToId.get(apk);
    if (target) await pg.query('UPDATE visites SET "visiteLieeId"=$2 WHERE id=$1', [id, target]); else skip('visites', 'visite liée introuvable');
  }
  const ok = new Set((await pg.query('SELECT id FROM visites')).rows.map((r) => r.id));

  // Satellites d'une visite : lecture par paquets, conversion par le mapper partagé, écriture upsert.
  const satellite = async (nom, table, cols, source, mapper) => {
    const c = stat(nom);
    for await (const rows of batches(source.table, { where: source.where })) {
      c.lus += rows.length;
      const out = [];
      for (const r of rows) {
        const m = mapper(r);
        if (m._skip) { skip(nom, m._skip); continue; }
        out.push(m);
      }
      await upsert(table, cols, out);
      c.ecrits += out.length;
    }
  };
  await satellite('visite_dns', 'visite_dns', ['id', 'visiteId', 'type', 'marque', 'gamme', 'metrage', 'createdAt'], { table: 'visite_dn', where: 'deleted = 0' }, (r) => M.mapVisiteDn(r, ok));
  // Règle de conservation : photos de visite gardées 3 ans maximum (les plus anciennes ne sont pas reprises).
  await satellite('visite_photos', 'visite_photos', ['id', 'visiteId', 'fichier', 'taille', 'idVisiteApk', 'appName', 'createdAt'], { table: 'visite_photo', where: 'date_creation >= NOW() - INTERVAL 3 YEAR' }, (r) => M.mapVisitePhoto(r, ok));
  await satellite('visite_steps', 'visite_steps', ['id', 'visiteId', 'etape', 'horodatage', 'createdAt'], { table: 'visite_step' }, (r) => M.mapVisiteStep(r, ok));
  await satellite('visite_promos', 'visite_promos', ['id', 'visiteId', 'articleId', 'createdAt'], { table: 'visite_promo' }, (r) => M.mapVisitePromo(r, ctx, ok));
};

/** Récurrences (plannification), occurrences (planning), tournées types. */
steps.planning = async () => {
  await loadMaps();
  let st = stat('plannifications');
  const pl = [];
  for (const r of await q('SELECT * FROM plannification')) {
    st.lus++;
    const m = M.mapPlannification(r, ctx);
    if (m._skip) { skip('plannifications', m._skip); continue; }
    pl.push(m);
  }
  await upsert('plannifications', ['id', 'promoteurId', 'clientId', 'jours', 'recurrence', 'dateDebut', 'dateFin', 'createdAt', 'updatedAt', 'deletedAt'], pl);
  st.ecrits = pl.length;
  // Récurrences réellement écrites (planning.id_plannification = plannification.unique_id).
  const planOk = new Set(pl.map((p) => p.id));

  st = stat('plannings');
  for await (const rows of batches('planning')) {
    st.lus += rows.length;
    const out = [];
    for (const r of rows) {
      const planId = M.plannificationIdDe(r.id_plannification);
      const m = M.mapPlanning(r, ctx, planId && planOk.has(planId) ? planId : null);
      if (m._skip) { skip('plannings', m._skip); continue; }
      out.push(m);
    }
    await upsert('plannings', Object.keys(out[0] ?? { id: 1 }), out);
    st.ecrits += out.length;
  }

  st = stat('tournees');
  for await (const rows of batches('tournee')) {
    st.lus += rows.length;
    const out = [];
    for (const r of rows) {
      const m = M.mapTournee(r, ctx);
      if (m._skip) { skip('tournees', m._skip); continue; }
      out.push(m);
    }
    await upsert('tournees', Object.keys(out[0] ?? { id: 1 }), out);
    st.ecrits += out.length;
  }
};

/**
 * Commandes saisies sur l'app mobile (commande_apk + commande_apk_produits).
 * - idCommandeApk = commande_apk.id (≤ 10 car.) : c'est la valeur que commandes_as400.id_commande_apk
 *   référence (le vrai id_apk legacy fait jusqu'à 24 car. et ne rentre pas dans la colonne).
 * - Le champ legacy `user` est le login ; id_produit est le code article (id_as400).
 */
steps.commandes_apk = async () => {
  await loadMaps();
  const st = stat('commandes_apk');
  const ok = new Set();
  for await (const rows of batches('commande_apk', { where: 'deleted = 0' })) {
    st.lus += rows.length;
    const out = [];
    for (const r of rows) {
      const m = M.mapCommandeApk(r, ctx);
      if (m._skip) { skip('commandes_apk', m._skip); continue; }
      ok.add(r.id);
      out.push(m);
    }
    await upsert('commandes_apk', ['id', 'idCommandeApk', 'promoteurId', 'clientId', 'commentaire', 'dateCommande', 'createdAt', 'updatedAt'], out, ['idCommandeApk']);
    st.ecrits += out.length;
  }
  // l'upsert est sur idCommandeApk : relire les ids réellement en base pour les lignes
  const idByApk = new Map((await pg.query('SELECT "idCommandeApk" k, id FROM commandes_apk')).rows.map((r) => [r.k, r.id]));
  const c = stat('commande_apk_lignes');
  const ordre = new Map();
  for await (const rows of batches('commande_apk_produits')) {
    c.lus += rows.length;
    const out = [];
    for (const r of rows) {
      const cid = ok.has(r.id_commande_apk) ? idByApk.get(String(r.id_commande_apk)) : null;
      const n = (ordre.get(r.id_commande_apk) ?? 0) + 1;
      const m = M.mapCommandeApkLigne(r, ctx, cid, n);
      if (m._skip) { skip('commande_apk_lignes', m._skip); continue; }
      ordre.set(r.id_commande_apk, n);
      out.push(m);
    }
    await upsert('commande_apk_lignes', ['id', 'commandeApkId', 'ordre', 'articleId', 'quantite', 'prixIndicatif'], out);
    c.ecrits += out.length;
  }
};

/**
 * Historique des commandes ERP (commandes_as400 -> commandes + commande_lignes).
 * - En-tête = une par `numero` ; upsert sur numero SANS toucher au suivi de livraison (géré par l'ADV).
 * - Piège legacy : annee/mois/jour_annul = date de COMMANDE ; l'annulation est dans checky/m/d.
 * - Lien commande mobile : id_commande_apk legacy est zéro-complété ('000128752') -> '128752', comme
 *   commandes_apk.idCommandeApk. (À répercuter dans l'import CDJ pour rester cohérent.)
 * - Client / article introuvables : la commande/ligne est gardée (clientId/articleId null, snapshot ERP conservé).
 */
steps.commandes = async () => {
  await loadMaps();
  const st = stat('commandes');
  const heads = await q(`SELECT a.*, g.ck FROM commandes_as400 a
    JOIN (SELECT numero, MIN(id) mid, MAX(CONCAT(checky, checkm, checkd)) ck FROM commandes_as400 GROUP BY numero) g ON g.mid = a.id`);
  st.lus = heads.length;
  const rows = heads.map((h) => M.mapCommandeEntete(h, ctx));
  // upsert sur numero : on ne met à jour que les champs ERP (pas statutLivraison & co).
  const cols = Object.keys(rows[0]);
  const idByNumero = new Map();
  const per = Math.floor(60000 / cols.length);
  for (let i = 0; i < rows.length; i += per) {
    const chunk = rows.slice(i, i + per);
    const params = [];
    const values = chunk.map((r) => `(${cols.map((c) => { params.push(r[c] ?? null); return `$${params.length}`; }).join(',')})`).join(',');
    const upd = cols.filter((c) => !['id', 'numero', 'createdAt'].includes(c)).map((c) => `"${c}"=EXCLUDED."${c}"`).join(',');
    const res = await pg.query(`INSERT INTO commandes (${cols.map((c) => `"${c}"`).join(',')}) VALUES ${values} ON CONFLICT (numero) DO UPDATE SET ${upd} RETURNING id, numero`, params);
    for (const r of res.rows) idByNumero.set(r.numero, r.id);
  }
  st.ecrits = rows.length;

  const c = stat('commande_lignes');
  for await (const batch of batches('commandes_as400', { size: 20000 })) {
    c.lus += batch.length;
    const out = [];
    for (const r of batch) {
      const m = M.mapCommandeLigne(r, ctx, idByNumero.get(s(r.numero)));
      if (m._skip) { skip('commande_lignes', m._skip); continue; }
      out.push(m);
    }
    await upsert('commande_lignes', ['id', 'commandeId', 'noLigne', 'articleId', 'libelleArticle', 'quantite', 'montant', 'createdAt', 'updatedAt'], out, ['commandeId', 'noLigne']);
    c.ecrits += out.length;
  }
};

// ---------------------------------------------------------------- main
async function main() {
  const wanted = process.argv.slice(2);
  if (wanted.includes('--list')) return console.log(Object.keys(steps).join('\n'));
  const run = wanted.length ? wanted : Object.keys(steps);
  for (const n of run) if (!steps[n]) throw new Error(`étape inconnue : ${n} (disponibles : ${Object.keys(steps).join(', ')})`);

  my = await mysql.createConnection({
    host: env.MIGRATION_SRC_HOST ?? '127.0.0.1', port: Number(env.MIGRATION_SRC_PORT ?? 3307), user: 'root',
    password: env.MYSQL_STAGING_ROOT_PASSWORD, database: env.MYSQL_STAGING_DATABASE, dateStrings: true, charset: 'UTF8MB4_GENERAL_CI',
  });
  pg = new PgClient({ host: env.MIGRATION_DST_HOST ?? '127.0.0.1', port: Number(env.MIGRATION_DST_PORT ?? 5432), user: 'crm', password: env.POSTGRES_PASSWORD, database: env.MIGRATION_DST_DATABASE ?? 'crm' });
  await pg.connect();
  await loadMaps();
  for (const n of run) {
    const t0 = Date.now();
    console.log(`== ${n}`);
    await steps[n]();
    console.log(`   ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  }
  console.log('\n=== Rapport ===');
  console.log(JSON.stringify(report, null, 2));
  await my.end();
  await pg.end();
}
main().catch((e) => { console.error(e); process.exit(1); });
