-- MOD-06/MOD-07 – regras de integridade de prioridades, comunicação de risco, recomendações e cenários.

ALTER TABLE "priority_assessments" ADD CONSTRAINT "priority_assessments_created_by_fk" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "priority_assessments" ADD CONSTRAINT "priority_assessments_updated_by_fk" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "priority_assessments" ADD CONSTRAINT "priority_assessments_validated_by_fk" FOREIGN KEY ("validated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "safety_communications" ADD CONSTRAINT "safety_communications_created_by_fk" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "technical_recommendations" ADD CONSTRAINT "technical_recommendations_created_by_fk" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "technical_recommendations" ADD CONSTRAINT "technical_recommendations_updated_by_fk" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;

-- RF-070: avaliação validada exige justificativa (e prazo, RF-073); risco imediato exige as medidas; reclassificação exige motivo (RF-074).
ALTER TABLE "priority_assessments"
  ADD CONSTRAINT "priority_assessments_validated_complete" CHECK ("assessment_status" NOT IN ('VALIDATED', 'SUPERSEDED') OR (
    length(btrim(coalesce("justification", ''))) > 0 AND "treatment_deadline" IS NOT NULL AND "validated_by_id" IS NOT NULL AND "validated_at" IS NOT NULL)),
  ADD CONSTRAINT "priority_assessments_immediate" CHECK (NOT "immediate_risk" OR length(btrim(coalesce("immediate_measures", ''))) > 0),
  ADD CONSTRAINT "priority_assessments_matrix" CHECK (("methodology_id" IS NULL AND "probability_level" IS NULL AND "consequence_level" IS NULL)
    OR ("methodology_id" IS NOT NULL AND "probability_level" >= 1 AND "consequence_level" >= 1));
CREATE UNIQUE INDEX "priority_assessments_one_validated" ON "priority_assessments" ("occurrence_id") WHERE "assessment_status" = 'VALIDATED';
CREATE UNIQUE INDEX "priority_assessments_one_proposed" ON "priority_assessments" ("occurrence_id") WHERE "assessment_status" = 'PROPOSED';

ALTER TABLE "safety_communications" ADD CONSTRAINT "safety_communications_text" CHECK (length(btrim("communicated_to")) > 0 AND length(btrim("channel")) > 0 AND length(btrim("message")) > 0);
ALTER TABLE "priority_criteria" ADD CONSTRAINT "priority_criteria_text" CHECK (length(btrim("title")) > 0 AND length(btrim("description")) > 0);
ALTER TABLE "risk_methodologies" ADD CONSTRAINT "risk_methodologies_levels" CHECK (cardinality("probability_levels") BETWEEN 2 AND 10 AND cardinality("consequence_levels") BETWEEN 2 AND 10);
ALTER TABLE "technical_recommendations"
  ADD CONSTRAINT "technical_recommendations_text" CHECK (length(btrim("title")) > 0 AND length(btrim("description")) > 0),
  ADD CONSTRAINT "technical_recommendations_public_code_format" CHECK ("public_code" ~ '^REC-[0-9]{6,}$');
ALTER TABLE "diagnosis_scenarios" ADD CONSTRAINT "diagnosis_scenarios_text" CHECK (length(btrim("title")) > 0 AND length(btrim("expected_evolution")) > 0 AND length(btrim("basis")) > 0);

-- RF-076: avaliação validada ou substituída não muda (só passa de validada para substituída) e nada é apagado.
CREATE OR REPLACE FUNCTION siigp_assessment_lock() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'integrity: avaliações de prioridade não são apagadas' USING ERRCODE = '23514'; END IF;
  IF OLD."assessment_status" IN ('VALIDATED', 'SUPERSEDED', 'DISCARDED') THEN
    IF (to_jsonb(NEW) - 'assessment_status' - 'superseded_at' - 'updated_at') IS DISTINCT FROM (to_jsonb(OLD) - 'assessment_status' - 'superseded_at' - 'updated_at')
       OR NOT (NEW."assessment_status" = OLD."assessment_status" OR (OLD."assessment_status" = 'VALIDATED' AND NEW."assessment_status" = 'SUPERSEDED')) THEN
      RAISE EXCEPTION 'integrity: avaliação de prioridade validada não pode ser alterada; registre uma reclassificação' USING ERRCODE = '23514';
    END IF;
  END IF;
  IF NEW."occurrence_id" <> OLD."occurrence_id" OR NEW."revision" <> OLD."revision" OR NEW."created_by_id" <> OLD."created_by_id" THEN
    RAISE EXCEPTION 'integrity: a identificação da avaliação não pode ser alterada' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

-- Validação só por revisor técnico ativo da organização.
CREATE OR REPLACE FUNCTION siigp_assessment_validator() RETURNS trigger AS $$
DECLARE ok boolean;
BEGIN
  IF NEW."assessment_status" = 'VALIDATED' AND (TG_OP = 'INSERT' OR OLD."assessment_status" <> 'VALIDATED') THEN
    SELECT EXISTS (SELECT 1 FROM "users" u WHERE u."id" = NEW."validated_by_id" AND u."organization_id" = NEW."organization_id" AND u."technical_reviewer" AND u."status" = 'ACTIVE') INTO ok;
    IF NOT ok THEN RAISE EXCEPTION 'integrity: a validação da prioridade exige um profissional autorizado (revisor técnico)' USING ERRCODE = '23514'; END IF;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

-- Cenários só mudam com o diagnóstico em elaboração.
CREATE OR REPLACE FUNCTION siigp_scenario_lock() RETURNS trigger AS $$
DECLARE st diagnosis_status; did uuid;
BEGIN
  did := CASE WHEN TG_OP = 'DELETE' THEN OLD."diagnosis_id" ELSE NEW."diagnosis_id" END;
  SELECT "diagnosis_status" INTO st FROM "occurrence_diagnoses" WHERE "id" = did;
  IF st NOT IN ('DRAFT', 'RETURNED') THEN
    RAISE EXCEPTION 'integrity: os cenários de um diagnóstico enviado ou aprovado não podem ser alterados' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

-- Evidências e causas gravadas no envio do diagnóstico também ficam travadas.
CREATE OR REPLACE FUNCTION siigp_diagnosis_snapshot_lock() RETURNS trigger AS $$
BEGIN
  IF OLD."diagnosis_status" IN ('IN_REVIEW', 'APPROVED', 'SUPERSEDED') AND (
    NEW."limitations" IS DISTINCT FROM OLD."limitations" OR NEW."cause_snapshot" IS DISTINCT FROM OLD."cause_snapshot" OR NEW."evidence_snapshot" IS DISTINCT FROM OLD."evidence_snapshot") THEN
    RAISE EXCEPTION 'integrity: diagnóstico em validação ou aprovado não pode ser alterado' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER "technical_recommendations_public_code" BEFORE INSERT OR UPDATE ON "technical_recommendations" FOR EACH ROW EXECUTE FUNCTION siigp_public_code('REC-');
CREATE TRIGGER "technical_recommendations_occ" BEFORE INSERT OR UPDATE ON "technical_recommendations" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('field_occurrences', 'occurrence_id');
CREATE TRIGGER "technical_recommendations_immutable" BEFORE UPDATE ON "technical_recommendations" FOR EACH ROW EXECUTE FUNCTION siigp_cols_immutable('organization_id', 'occurrence_id', 'created_by_id', 'created_at');
CREATE TRIGGER "technical_recommendations_no_delete" BEFORE DELETE ON "technical_recommendations" FOR EACH ROW EXECUTE FUNCTION siigp_no_delete();

CREATE TRIGGER "priority_assessments_occ" BEFORE INSERT OR UPDATE ON "priority_assessments" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('field_occurrences', 'occurrence_id');
CREATE TRIGGER "priority_assessments_criterion" BEFORE INSERT OR UPDATE ON "priority_assessments" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('priority_criteria', 'criterion_id');
CREATE TRIGGER "priority_assessments_methodology" BEFORE INSERT OR UPDATE ON "priority_assessments" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('risk_methodologies', 'methodology_id');
CREATE TRIGGER "priority_assessments_lock" BEFORE UPDATE OR DELETE ON "priority_assessments" FOR EACH ROW EXECUTE FUNCTION siigp_assessment_lock();
CREATE TRIGGER "priority_assessments_validator" BEFORE INSERT OR UPDATE ON "priority_assessments" FOR EACH ROW EXECUTE FUNCTION siigp_assessment_validator();

CREATE TRIGGER "safety_communications_occ" BEFORE INSERT ON "safety_communications" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('field_occurrences', 'occurrence_id');
CREATE TRIGGER "safety_communications_append_only" BEFORE UPDATE OR DELETE ON "safety_communications" FOR EACH ROW EXECUTE FUNCTION siigp_append_only();

CREATE TRIGGER "diagnosis_scenarios_same_org" BEFORE INSERT OR UPDATE ON "diagnosis_scenarios" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('occurrence_diagnoses', 'diagnosis_id');
CREATE TRIGGER "diagnosis_scenarios_lock" BEFORE INSERT OR UPDATE OR DELETE ON "diagnosis_scenarios" FOR EACH ROW EXECUTE FUNCTION siigp_scenario_lock();
CREATE TRIGGER "occurrence_diagnoses_snapshot_lock" BEFORE UPDATE ON "occurrence_diagnoses" FOR EACH ROW EXECUTE FUNCTION siigp_diagnosis_snapshot_lock();
CREATE TRIGGER "priority_criteria_section" BEFORE INSERT OR UPDATE ON "priority_criteria" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('norm_sections', 'norm_section_id');
