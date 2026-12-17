-- Règle de la direction commerciale (transmise le 03/12/2026) : classes A++ à C, une visite PEM par mois
-- (4 semaines) ; classes D à G, une visite tous les deux mois (8 semaines). Les lignes existantes sont
-- alignées sur cette règle ; elles restent modifiables dans la console d'administration.
INSERT INTO "frequences_pem_classes" ("id", "niveauClass", "semaines", "updatedAt")
SELECT gen_random_uuid(), c::"NiveauClass", 4, CURRENT_TIMESTAMP
FROM unnest(ARRAY['A++', 'A+', 'A', 'B', 'C']) AS c
ON CONFLICT ("niveauClass") DO UPDATE SET "semaines" = EXCLUDED."semaines", "updatedAt" = CURRENT_TIMESTAMP;

INSERT INTO "frequences_pem_classes" ("id", "niveauClass", "semaines", "updatedAt")
SELECT gen_random_uuid(), c::"NiveauClass", 8, CURRENT_TIMESTAMP
FROM unnest(ARRAY['D', 'E', 'F', 'G']) AS c
ON CONFLICT ("niveauClass") DO UPDATE SET "semaines" = EXCLUDED."semaines", "updatedAt" = CURRENT_TIMESTAMP;
