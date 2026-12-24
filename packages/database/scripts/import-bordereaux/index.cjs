#!/usr/bin/env node
/**
 * Import des bordereaux de rappel : ancien CRM (MySQL `retours_produits_apk`, lecture seule) -> Postgres.
 * Relançable : identifiants UUID v5 déterministes ; un bordereau déjà importé n'est complété que si son promoteur ou son magasin manquait.
 *
 *   node scripts/import-bordereaux/index.cjs [--source=direct|staging] [--dry-run]     (depuis packages/database)
 *
 * Photos : voir scripts/copy-photos-rappels.sh (copie séparée).
 */
const path = require('node:path');
const mysql = require('mysql2/promise');
const { Client: PgClient } = require('pg');
require('dotenv').config({ path: path.resolve(__dirname, '../../../../.env'), quiet: true });
const { uuid5, s } = require('../migrate-legacy/mappers.cjs');

const env = process.env;
const args = process.argv.slice(2);
const DRY = args.includes('--dry-run');
const SOURCE = args.find((a) => a.startsWith('--source='))?.slice(9) ?? 'direct';

function configSource() {
  if (SOURCE === 'direct') {
    return { host: env.OLD_CRM_MYSQL_HOST, port: Number(env.OLD_CRM_MYSQL_PORT), user: env.OLD_CRM_MYSQL_USER, password: env.OLD_CRM_MYSQL_PASSWORD, database: env.OLD_CRM_MYSQL_DATABASE };
  }
  if (SOURCE === 'staging') {
    return { host: '127.0.0.1', port: 3307, user: 'root', password: env.MYSQL_STAGING_ROOT_PASSWORD, database: env.MYSQL_STAGING_DATABASE };
  }
  throw new Error(`--source inconnue : ${SOURCE} (direct|staging)`);
}

async function main() {
  const my = await mysql.createConnection({ ...configSource(), dateStrings: true, connectTimeout: 15000 });
  await my.query('SET SESSION TRANSACTION READ ONLY');
  const pg = new PgClient({ connectionString: env.SYNC_PG_URL ?? `postgresql://${env.POSTGRES_USER ?? 'crm'}:${encodeURIComponent(env.POSTGRES_PASSWORD ?? '')}@127.0.0.1:5432/crm` });
  await pg.connect();
  try {
    const carte = async (sql) => new Map((await pg.query(sql)).rows.map((r) => [r.c, r.id]));
    const clients = await carte('SELECT id, "codeAs400" c FROM clients');
    const articles = await carte('SELECT id, "codeAs400" c FROM articles');
    const logins = await carte('SELECT id, lower(username) c FROM users');
    const [users] = await my.query('SELECT id, login FROM `user`');
    const promoteurs = new Map(users.map((u) => [u.id, logins.get(String(u.login).toLowerCase())]));

    const [rows] = await my.query('SELECT * FROM retours_produits_apk ORDER BY id');
    const bordereaux = new Map();
    const lignes = [];
    for (const r of rows) {
      const numero = s(r.id_bordereau);
      if (!numero) continue;
      let b = bordereaux.get(numero);
      if (!b) {
        const code = s(r.code_magasin) ?? '';
        b = {
          id: uuid5(`bordereau-rappel:${numero}`), numero, promoteurId: promoteurs.get(r.user_id) ?? null,
          clientId: clients.get(code) ?? null, codeMagasin: code,
          dateRetour: s(r.date_retour) ?? s(r.created_at), photoNom: s(r.photo_path), lignes: 0,
        };
        bordereaux.set(numero, b);
      }
      const code = s(r.code_produit) ?? '';
      lignes.push({
        id: uuid5(`bordereau-rappel-ligne:${r.id}`), bordereauId: b.id, ordre: b.lignes++, articleId: articles.get(code) ?? null,
        codeProduit: code, ean: s(r.scan_produit), numLot: s(r.num_lot), quantite: Number(r.quantite) || 0, action: s(r.action_produit),
      });
    }
    const liste = [...bordereaux.values()];
    console.log(`source ${SOURCE} : ${liste.length} bordereaux, ${lignes.length} lignes ; sans promoteur ${liste.filter((b) => !b.promoteurId).length}, magasin inconnu ${liste.filter((b) => !b.clientId).length}`);
    if (DRY) return console.log('dry-run : rien écrit');

    await pg.query('BEGIN');
    // date_retour est une heure de Paris sans fuseau ; Prisma stocke de l'UTC.
    const b = await pg.query(
      `INSERT INTO bordereaux_rappel (id, numero, "promoteurId", "clientId", "codeMagasin", "dateRetour", "photoNom")
       SELECT id, numero, "promoteurId", "clientId", "codeMagasin", ("dateRetour"::timestamp AT TIME ZONE 'Europe/Paris') AT TIME ZONE 'UTC', "photoNom"
       FROM json_to_recordset($1::json) AS x(id uuid, numero text, "promoteurId" uuid, "clientId" uuid, "codeMagasin" text, "dateRetour" text, "photoNom" text)
       ON CONFLICT (id) DO UPDATE SET
         "promoteurId" = COALESCE(bordereaux_rappel."promoteurId", EXCLUDED."promoteurId"),
         "clientId" = COALESCE(bordereaux_rappel."clientId", EXCLUDED."clientId")`,
      [JSON.stringify(liste)],
    );
    let ecrites = 0;
    for (let i = 0; i < lignes.length; i += 5000) {
      const res = await pg.query(
        `INSERT INTO bordereaux_rappel_lignes (id, "bordereauId", ordre, "articleId", "codeProduit", ean, "numLot", quantite, action)
         SELECT * FROM json_to_recordset($1::json) AS x(id uuid, "bordereauId" uuid, ordre int, "articleId" uuid, "codeProduit" text, ean text, "numLot" text, quantite int, action text)
         ON CONFLICT DO NOTHING`,
        [JSON.stringify(lignes.slice(i, i + 5000))],
      );
      ecrites += res.rowCount;
    }
    await pg.query('COMMIT');
    console.log(`écrits : ${b.rowCount} bordereaux, ${ecrites} lignes`);
  } finally {
    await pg.end();
    await my.end();
  }
}

main().catch((e) => {
  console.error(`échec de l'import : ${e.code ?? ''} ${e.message}`);
  process.exit(1);
});
