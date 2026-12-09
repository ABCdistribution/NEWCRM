-- Classes « A++ » et « A+ » (Minos : A++ > A+ > A > B … > G).
-- Additive et idempotente : deux valeurs ajoutées à l'enum, aucune donnée modifiée, aucune colonne touchée.
-- L'ordre des insertions donne le tri A++, A+, A, B … G.
-- Une valeur d'enum ajoutée ne peut pas être utilisée dans la même transaction : cette migration n'insère donc aucune ligne
-- (les fréquences PEM par défaut de ces classes — A++ : 1 semaine, A+ : 2 semaines — sont portées par le code,
-- `FREQUENCE_PEM_PAR_CLASSE`, tant qu'aucune ligne n'existe dans « frequences_pem_classes »).
-- Retour arrière : PostgreSQL ne sait pas retirer une valeur d'enum ; laisser les valeurs (inoffensives) ou recréer le type
-- après avoir reclassé les clients / prospects concernés.
ALTER TYPE "NiveauClass" ADD VALUE IF NOT EXISTS 'A+' BEFORE 'A';
ALTER TYPE "NiveauClass" ADD VALUE IF NOT EXISTS 'A++' BEFORE 'A+';
