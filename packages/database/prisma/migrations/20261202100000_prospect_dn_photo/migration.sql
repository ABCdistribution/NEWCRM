-- DN concurrence d'un prospect (POST /prospects/:id/dn) et idempotence des pièces jointes de prospect (file d'envoi mobile).
-- Additive et idempotente : colonnes facultatives (NULL sur les lignes existantes), aucun DROP, aucun SET NOT NULL.
-- Retour arrière : ALTER TABLE "prospects" DROP CONSTRAINT IF EXISTS "prospects_dnConcurrenceParId_fkey" ;
-- ALTER TABLE "prospects" DROP COLUMN IF EXISTS "dnConcurrence", DROP COLUMN IF EXISTS "dnConcurrenceLe", DROP COLUMN IF EXISTS "dnConcurrenceParId" ;
-- DROP INDEX IF EXISTS "prospect_pieces_jointes_idApk_key" ; ALTER TABLE "prospect_pieces_jointes" DROP COLUMN IF EXISTS "idApk".
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "dnConcurrence" INTEGER;
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "dnConcurrenceLe" TIMESTAMP(3);
ALTER TABLE "prospects" ADD COLUMN IF NOT EXISTS "dnConcurrenceParId" UUID;

ALTER TABLE "prospect_pieces_jointes" ADD COLUMN IF NOT EXISTS "idApk" TEXT;

-- Même forme que l'index généré par Prisma pour `@unique` (les NULL ne se heurtent pas dans Postgres).
CREATE UNIQUE INDEX IF NOT EXISTS "prospect_pieces_jointes_idApk_key" ON "prospect_pieces_jointes"("idApk");

-- Même forme que la clé étrangère générée par Prisma (relation facultative).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'prospects_dnConcurrenceParId_fkey') THEN
    ALTER TABLE "prospects" ADD CONSTRAINT "prospects_dnConcurrenceParId_fkey"
      FOREIGN KEY ("dnConcurrenceParId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
