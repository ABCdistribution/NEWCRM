-- Supervision des téléphones : état remonté par l'application mobile (POST /mobile/etat).
-- Additive et idempotente : nouvelle table, aucune donnée existante touchée.
-- Retour arrière : DROP TABLE IF EXISTS "appareils_mobiles";
CREATE TABLE IF NOT EXISTS "appareils_mobiles" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "idAppareil" TEXT NOT NULL,
    "modele" TEXT,
    "systeme" TEXT,
    "versionApp" TEXT NOT NULL,
    "buildApp" INTEGER,
    "dernierContactAt" TIMESTAMP(3) NOT NULL,
    "derniereSynchroAt" TIMESTAMP(3),
    "visitesEnAttente" INTEGER NOT NULL DEFAULT 0,
    "commandesEnAttente" INTEGER NOT NULL DEFAULT 0,
    "derniereErreur" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "appareils_mobiles_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "appareils_mobiles_userId_idAppareil_key" ON "appareils_mobiles"("userId", "idAppareil");

CREATE INDEX IF NOT EXISTS "appareils_mobiles_dernierContactAt_idx" ON "appareils_mobiles"("dernierContactAt");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'appareils_mobiles_userId_fkey') THEN
    ALTER TABLE "appareils_mobiles" ADD CONSTRAINT "appareils_mobiles_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END
$$;
