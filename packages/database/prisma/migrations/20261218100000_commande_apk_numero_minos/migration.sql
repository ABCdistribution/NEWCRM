-- Numéro Minos (nom du fichier CDE<n°>.txt) attribué par le serveur dans une plage réservée au nouveau CRM.
-- Additive : deux colonnes nullables, un index unique, une séquence. Annulation :
--   DROP INDEX "commandes_apk_numeroMinos_key"; ALTER TABLE "commandes_apk" DROP COLUMN "numeroMinos", DROP COLUMN "exportMinosErreur"; DROP SEQUENCE commande_apk_numero_minos_seq;
-- L'ancien CRM numérote en auto-incrément (CDE0000074858 à CDE0000134052 au 2026-12-17) : la plage 8 000 001 à 8 999 999 est disjointe.
ALTER TABLE "commandes_apk" ADD COLUMN "numeroMinos" INTEGER;
ALTER TABLE "commandes_apk" ADD COLUMN "exportMinosErreur" TEXT;
CREATE UNIQUE INDEX "commandes_apk_numeroMinos_key" ON "commandes_apk"("numeroMinos");
CREATE SEQUENCE commande_apk_numero_minos_seq START 8000001 MINVALUE 8000001 MAXVALUE 8999999 NO CYCLE;
