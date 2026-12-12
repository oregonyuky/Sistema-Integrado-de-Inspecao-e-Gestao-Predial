-- Nível (1 a 4) das classificações técnicas de gravidade, risco e urgência: alimenta a barra e a cor na tabela de manifestações.
ALTER TABLE "technical_classifications" ADD COLUMN "level" INTEGER;
ALTER TABLE "technical_classifications"
  ADD CONSTRAINT "classifications_level_range" CHECK ("level" IS NULL OR "level" BETWEEN 1 AND 4),
  ADD CONSTRAINT "classifications_level_kind" CHECK ("level" IS NULL OR "kind" IN ('SEVERITY', 'RISK', 'URGENCY'));
