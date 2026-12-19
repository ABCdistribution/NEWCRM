-- Objectif de CA de chaque mois (AscendoPilot) ; vide tant que l'export ne le fournit pas.
ALTER TABLE "objectifs" ADD COLUMN "ciblesMois" DECIMAL(14,2)[] DEFAULT ARRAY[]::DECIMAL(14,2)[];
