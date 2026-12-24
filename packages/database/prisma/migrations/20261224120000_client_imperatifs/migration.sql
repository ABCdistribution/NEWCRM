-- Impératifs du magasin.
CREATE TABLE "client_imperatifs" (
    "clientId" UUID NOT NULL,
    "joursAutorises" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
    "avantOuverture" BOOLEAN,
    "chaussuresSecurite" BOOLEAN,
    "carteIdentite" BOOLEAN,
    "attestation" BOOLEAN,
    "livraison" TEXT,
    "flasher" BOOLEAN,
    "edi" BOOLEAN,
    "majPar" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "client_imperatifs_pkey" PRIMARY KEY ("clientId")
);
ALTER TABLE "client_imperatifs" ADD CONSTRAINT "client_imperatifs_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;
