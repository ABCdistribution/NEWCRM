#!/usr/bin/env node
/**
 * Préremplit les impératifs magasin depuis l'ancien CRM (`ref_client_infos`, lecture seule).
 * Relançable : ON CONFLICT DO NOTHING, une fiche déjà présente (donc une saisie du nouveau CRM) n'est jamais écrasée.
 *
 *   node scripts/import-imperatifs/index.cjs [--dry-run]     (depuis packages/database)
 */
const path = require('node:path');
const mysql = require('mysql2/promise');
const { Client: PgClient } = require('pg');
require('dotenv').config({ path: path.resolve(__dirname, '../../../../.env'), quiet: true });

const env = process.env;
const DRY = process.argv.includes('--dry-run');
const ouiNon = (v) => (Number(v) === 1 ? true : Number(v) === 2 ? false : null);
const choix = (v, table) => table[String(v ?? '').trim().toLowerCase()] ?? null;

async function main() {
  const my = await mysql.createConnection({ host: env.OLD_CRM_MYSQL_HOST, port: Number(env.OLD_CRM_MYSQL_PORT), user: env.OLD_CRM_MYSQL_USER, password: env.OLD_CRM_MYSQL_PASSWORD, database: env.OLD_CRM_MYSQL_DATABASE, connectTimeout: 15000 });
  await my.query('SET SESSION TRANSACTION READ ONLY');
  const pg = new PgClient({ connectionString: env.SYNC_PG_URL ?? `postgresql://${env.POSTGRES_USER ?? 'crm'}:${encodeURIComponent(env.POSTGRES_PASSWORD ?? '')}@127.0.0.1:5432/crm` });
  await pg.connect();
  try {
    const clients = new Map((await pg.query('SELECT id, "codeAs400" c FROM clients')).rows.map((r) => [r.c, r.id]));
    const [rows] = await my.query('SELECT * FROM ref_client_infos ORDER BY id');
    const fiches = new Map(); // la ligne la plus récente gagne
    for (const r of rows) {
      const clientId = clients.get(String(r.id_ref_client ?? '').trim());
      if (!clientId) continue;
      const f = {
        clientId,
        avantOuverture: ouiNon(r.cli_avant_ouverture),
        chaussuresSecurite: ouiNon(r.chaussures_secu),
        carteIdentite: ouiNon(r.cni),
        attestation: ouiNon(r.attestation),
        livraison: choix(r.cmd_labell, { direct: 'direct', base: 'base' }),
        flasher: ouiNon(r.flash),
        edi: choix(r.type_cmd, { edi: true, crm: false }),
      };
      if (Object.values(f).slice(1).some((v) => v !== null)) fiches.set(clientId, f);
    }
    console.log(`${rows.length} lignes lues, ${fiches.size} magasins avec au moins une information`);
    if (DRY) return console.log('dry-run : rien écrit');
    const res = await pg.query(
      `INSERT INTO client_imperatifs ("clientId", "avantOuverture", "chaussuresSecurite", "carteIdentite", attestation, livraison, flasher, edi)
       SELECT * FROM json_to_recordset($1::json) AS x("clientId" uuid, "avantOuverture" boolean, "chaussuresSecurite" boolean, "carteIdentite" boolean, attestation boolean, livraison text, flasher boolean, edi boolean)
       ON CONFLICT DO NOTHING`,
      [JSON.stringify([...fiches.values()])],
    );
    console.log(`écrits : ${res.rowCount}`);
  } finally {
    await pg.end();
    await my.end();
  }
}

main().catch((e) => {
  console.error(`échec de l'import : ${e.code ?? ''} ${e.message}`);
  process.exit(1);
});
