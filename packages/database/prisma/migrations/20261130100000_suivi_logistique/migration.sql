-- Suivi logistique DeliveryFlow (lecture seule) : migration additive (deux tables, aucun changement des tables existantes).
-- Retour arriere : DROP TABLE "suivi_logistique"; DROP TABLE "synchro_logistique";

-- CreateTable
CREATE TABLE "suivi_logistique" (
    "ol" TEXT NOT NULL,
    "flow" TEXT NOT NULL,
    "commercialType" TEXT,
    "commandeInitiale" TEXT,
    "numeroErp" TEXT,
    "codeClient" TEXT,
    "referenceClient" TEXT,
    "statut" TEXT,
    "groupeStatut" TEXT NOT NULL,
    "transporteur" TEXT,
    "dateExpedition" DATE,
    "dateLivraisonPrevue" DATE,
    "dateRendezVous" DATE,
    "dateLivraison" DATE,
    "nbColis" DOUBLE PRECISION,
    "nbPalettes" DOUBLE PRECISION,
    "poids" DOUBLE PRECISION,
    "colisLivres" INTEGER,
    "colisTotal" INTEGER,
    "retardJoursOuvres" INTEGER,
    "horsPerimetreAt" TIMESTAMP(3),
    "synchroId" TEXT,
    "liaisonTenteeAt" TIMESTAMP(3),
    "commandeId" UUID,
    "clientId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "suivi_logistique_pkey" PRIMARY KEY ("ol")
);

-- CreateTable
CREATE TABLE "synchro_logistique" (
    "id" TEXT NOT NULL,
    "checkpoint" TEXT,
    "derniereSynchroOkAt" TIMESTAMP(3),
    "dernierSnapshotAt" TIMESTAMP(3),
    "fluxLus" TEXT,
    "derniereTentativeAt" TIMESTAMP(3),
    "publishedAt" TIMESTAMP(3),
    "stale" BOOLEAN NOT NULL DEFAULT false,
    "derniereErreur" TEXT,
    "derniereErreurAt" TIMESTAMP(3),
    "erreursConsecutives" INTEGER NOT NULL DEFAULT 0,
    "prochaineTentativeApres" TIMESTAMP(3),
    "verrouJusqua" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "synchro_logistique_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "suivi_logistique_numeroErp_idx" ON "suivi_logistique"("numeroErp");

-- CreateIndex
CREATE INDEX "suivi_logistique_commandeId_idx" ON "suivi_logistique"("commandeId");

-- CreateIndex
CREATE INDEX "suivi_logistique_clientId_idx" ON "suivi_logistique"("clientId");

-- CreateIndex
CREATE INDEX "suivi_logistique_flow_groupeStatut_idx" ON "suivi_logistique"("flow", "groupeStatut");

-- CreateIndex
CREATE INDEX "suivi_logistique_horsPerimetreAt_idx" ON "suivi_logistique"("horsPerimetreAt");

-- AddForeignKey
ALTER TABLE "suivi_logistique" ADD CONSTRAINT "suivi_logistique_commandeId_fkey" FOREIGN KEY ("commandeId") REFERENCES "commandes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "suivi_logistique" ADD CONSTRAINT "suivi_logistique_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE SET NULL ON UPDATE CASCADE;

