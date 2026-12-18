-- Synchronisation incrémentale ancien CRM -> nouveau CRM (packages/database/scripts/sync-ancien-crm).
-- ADDITIVE : deux tables techniques nouvelles, aucune table existante modifiée.
-- Annulation : DROP TABLE "sync_ancien_crm_lignes"; DROP TABLE "sync_ancien_crm_curseurs";
--
-- sync_ancien_crm_lignes : pour chaque ligne écrite par la synchro, la valeur de "updatedAt" qu'elle a posée
--   (row_updated_at) et la version source correspondante (source_modif). Si "updatedAt" de la ligne diffère ensuite
--   de row_updated_at, la ligne a été modifiée dans le NOUVEAU CRM : elle devient « protégée » et n'est plus jamais
--   réécrite par la synchro (le nouveau CRM fait foi).
CREATE TABLE "sync_ancien_crm_lignes" (
    "table_name"     TEXT         NOT NULL,
    "row_id"         UUID         NOT NULL,
    "source_modif"   TEXT,
    "row_updated_at" TIMESTAMP(3) NOT NULL,
    "protege"        BOOLEAN      NOT NULL DEFAULT false,
    "synchronise_le" TIMESTAMP(3) NOT NULL DEFAULT (now() AT TIME ZONE 'UTC'),

    CONSTRAINT "sync_ancien_crm_lignes_pkey" PRIMARY KEY ("table_name", "row_id")
);

-- sync_ancien_crm_curseurs : dernière synchro réussie par domaine (curseur de lecture côté ancien CRM).
CREATE TABLE "sync_ancien_crm_curseurs" (
    "domaine"              TEXT         NOT NULL,
    "curseur"              TEXT         NOT NULL,
    "derniere_modif_source" TEXT,
    "mis_a_jour_le"        TIMESTAMP(3) NOT NULL DEFAULT (now() AT TIME ZONE 'UTC'),

    CONSTRAINT "sync_ancien_crm_curseurs_pkey" PRIMARY KEY ("domaine")
);
