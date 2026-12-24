-- Bordereaux de retour des rappels produits (repris de l'ancien CRM).
CREATE TABLE "bordereaux_rappel" (
    "id" UUID NOT NULL,
    "numero" TEXT NOT NULL,
    "promoteurId" UUID,
    "clientId" UUID,
    "codeMagasin" TEXT NOT NULL,
    "dateRetour" TIMESTAMP(3) NOT NULL,
    "photoNom" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "bordereaux_rappel_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "bordereaux_rappel_lignes" (
    "id" UUID NOT NULL,
    "bordereauId" UUID NOT NULL,
    "ordre" INTEGER NOT NULL,
    "articleId" UUID,
    "codeProduit" TEXT NOT NULL,
    "ean" TEXT,
    "numLot" TEXT,
    "quantite" INTEGER NOT NULL DEFAULT 0,
    "action" TEXT,
    CONSTRAINT "bordereaux_rappel_lignes_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "bordereaux_rappel_numero_key" ON "bordereaux_rappel"("numero");
CREATE INDEX "bordereaux_rappel_promoteurId_idx" ON "bordereaux_rappel"("promoteurId");
CREATE INDEX "bordereaux_rappel_clientId_idx" ON "bordereaux_rappel"("clientId");
CREATE INDEX "bordereaux_rappel_dateRetour_idx" ON "bordereaux_rappel"("dateRetour");
CREATE INDEX "bordereaux_rappel_lignes_bordereauId_idx" ON "bordereaux_rappel_lignes"("bordereauId");

ALTER TABLE "bordereaux_rappel" ADD CONSTRAINT "bordereaux_rappel_promoteurId_fkey" FOREIGN KEY ("promoteurId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "bordereaux_rappel" ADD CONSTRAINT "bordereaux_rappel_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "bordereaux_rappel_lignes" ADD CONSTRAINT "bordereaux_rappel_lignes_bordereauId_fkey" FOREIGN KEY ("bordereauId") REFERENCES "bordereaux_rappel"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "bordereaux_rappel_lignes" ADD CONSTRAINT "bordereaux_rappel_lignes_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "articles"("id") ON DELETE SET NULL ON UPDATE CASCADE;
