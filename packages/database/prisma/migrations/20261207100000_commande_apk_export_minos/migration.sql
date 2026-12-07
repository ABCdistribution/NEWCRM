-- Export des commandes mobiles vers Minos (fichiers CDE<n°>.txt) : date de dépôt du fichier, pour ne jamais l'écrire deux fois.
-- Additive et idempotente : colonne facultative (NULL sur les lignes existantes), aucun DROP, aucun SET NOT NULL.
-- Retour arrière : ALTER TABLE "commandes_apk" DROP COLUMN IF EXISTS "exporteeMinosLe".
ALTER TABLE "commandes_apk" ADD COLUMN IF NOT EXISTS "exporteeMinosLe" TIMESTAMP(3);
