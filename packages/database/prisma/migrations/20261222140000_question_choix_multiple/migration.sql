-- Questions « choix multiple » du questionnaire de fin de visite.
-- Additive et idempotente : une valeur d'enum et une colonne avec défaut vide, aucune donnée modifiée.
-- Une valeur d'enum ajoutée ne peut pas être utilisée dans la même transaction : aucune ligne n'est insérée ici.
-- Retour arrière : retirer la colonne "options" à la main (la valeur d'enum reste, inoffensive).
ALTER TYPE "TypeQuestion" ADD VALUE IF NOT EXISTS 'CHOIX_MULTIPLE';
ALTER TABLE "questions_visite" ADD COLUMN IF NOT EXISTS "options" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
