-- Fichier unique (image ou PDF) attaché à une news, stocké en base.
-- Additive et idempotente : nouvelle table, aucune donnée existante touchée.
-- Retour arrière : DROP TABLE IF EXISTS "news_fichiers";
CREATE TABLE IF NOT EXISTS "news_fichiers" (
    "id" UUID NOT NULL,
    "newsId" UUID NOT NULL,
    "nom" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "taille" INTEGER NOT NULL,
    "donnees" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "news_fichiers_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "news_fichiers_newsId_key" ON "news_fichiers"("newsId");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'news_fichiers_newsId_fkey') THEN
    ALTER TABLE "news_fichiers" ADD CONSTRAINT "news_fichiers_newsId_fkey" FOREIGN KEY ("newsId") REFERENCES "news"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
