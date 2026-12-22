-- Journal de suivi des applis mobiles (POST /mobile/journal).
-- Additive et idempotente : nouvelle table, aucune donnée existante touchée.
-- Retour arrière : DROP TABLE IF EXISTS "journal_mobile";
CREATE TABLE IF NOT EXISTS "journal_mobile" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "idAppareil" TEXT NOT NULL,
    "versionApp" TEXT NOT NULL,
    "idApk" TEXT NOT NULL,
    "niveau" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "contexte" JSONB,
    "survenuLe" TIMESTAMP(3) NOT NULL,
    "recuLe" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "journal_mobile_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "journal_mobile_userId_idApk_key" ON "journal_mobile"("userId", "idApk");
CREATE INDEX IF NOT EXISTS "journal_mobile_userId_recuLe_idx" ON "journal_mobile"("userId", "recuLe");
CREATE INDEX IF NOT EXISTS "journal_mobile_niveau_recuLe_idx" ON "journal_mobile"("niveau", "recuLe");
CREATE INDEX IF NOT EXISTS "journal_mobile_recuLe_idx" ON "journal_mobile"("recuLe");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'journal_mobile_userId_fkey') THEN
    ALTER TABLE "journal_mobile" ADD CONSTRAINT "journal_mobile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END
$$;
