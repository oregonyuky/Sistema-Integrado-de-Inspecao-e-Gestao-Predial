-- MOD-05 – regras de integridade da caracterização, diagnóstico e validação técnica.

-- ═════════════ RF-054: identificadores públicos (permanentes) ═════════════
CREATE OR REPLACE FUNCTION siigp_public_code() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW."public_code" := TG_ARGV[0] || lpad(NEW."seq"::text, 6, '0');
  ELSIF NEW."seq" <> OLD."seq" OR NEW."public_code" <> OLD."public_code" OR NEW."id" <> OLD."id" THEN
    RAISE EXCEPTION 'integrity: o identificador público não pode ser alterado' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER "field_occurrences_public_code" BEFORE INSERT OR UPDATE ON "field_occurrences" FOR EACH ROW EXECUTE FUNCTION siigp_public_code('OCR-');
CREATE TRIGGER "document_nonconformities_public_code" BEFORE INSERT OR UPDATE ON "document_nonconformities" FOR EACH ROW EXECUTE FUNCTION siigp_public_code('NCD-');
ALTER TABLE "field_occurrences" ADD CONSTRAINT "field_occurrences_public_code_format" CHECK ("public_code" ~ '^OCR-[0-9]{6,}$');
ALTER TABLE "document_nonconformities" ADD CONSTRAINT "document_nonconformities_public_code_format" CHECK ("public_code" ~ '^NCD-[0-9]{6,}$');

-- ═════════════ Autoria ═════════════
ALTER TABLE "field_occurrences" ADD CONSTRAINT "field_occurrences_analysis_by_fk" FOREIGN KEY ("analysis_updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "occurrence_documents" ADD CONSTRAINT "occurrence_documents_created_by_fk" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "occurrence_investigations" ADD CONSTRAINT "occurrence_investigations_created_by_fk" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "occurrence_investigations" ADD CONSTRAINT "occurrence_investigations_updated_by_fk" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "occurrence_diagnoses" ADD CONSTRAINT "occurrence_diagnoses_author_fk" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "occurrence_diagnoses" ADD CONSTRAINT "occurrence_diagnoses_submitted_by_fk" FOREIGN KEY ("submitted_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "occurrence_diagnoses" ADD CONSTRAINT "occurrence_diagnoses_approved_by_fk" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "occurrence_diagnoses" ADD CONSTRAINT "occurrence_diagnoses_updated_by_fk" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "diagnosis_reviews" ADD CONSTRAINT "diagnosis_reviews_reviewer_fk" FOREIGN KEY ("reviewer_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "document_nonconformities" ADD CONSTRAINT "document_nonconformities_created_by_fk" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "document_nonconformities" ADD CONSTRAINT "document_nonconformities_updated_by_fk" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;

-- ═════════════ Regras de preenchimento ═════════════
ALTER TABLE "users" ADD CONSTRAINT "users_reviewer_registry" CHECK (NOT "technical_reviewer" OR length(btrim(coalesce("professional_registry", ''))) > 0);

ALTER TABLE "field_occurrences"
  -- RF-059: hipótese exige descrição e fundamentação; causa indeterminada exige justificativa.
  ADD CONSTRAINT "field_occurrences_cause" CHECK (
    ("cause_status" IS NULL)
    OR ("cause_status" = 'HYPOTHESIS' AND length(btrim(coalesce("cause_description", ''))) > 0 AND length(btrim(coalesce("cause_basis", ''))) > 0)
    OR ("cause_status" = 'INDETERMINATE' AND length(btrim(coalesce("cause_basis", ''))) > 0)),
  ADD CONSTRAINT "field_occurrences_mechanism" CHECK ("mechanism_status" IS NULL OR length(btrim(coalesce("mechanism_description", ''))) > 0),
  ADD CONSTRAINT "field_occurrences_extent" CHECK ("extent_value" IS NULL OR ("extent_value" >= 0 AND length(btrim(coalesce("extent_unit", ''))) > 0)),
  -- RF-063: evolução registrada exige as evidências temporais (ou o motivo de não ter sido avaliada).
  ADD CONSTRAINT "field_occurrences_evolution" CHECK ("evolution" IS NULL OR length(btrim(coalesce("evolution_evidence", ''))) > 0),
  ADD CONSTRAINT "field_occurrences_previous_not_self" CHECK ("previous_occurrence_id" IS NULL OR "previous_occurrence_id" <> "id");

ALTER TABLE "occurrence_investigations"
  ADD CONSTRAINT "occurrence_investigations_text" CHECK (length(btrim("kind")) > 0 AND length(btrim("justification")) > 0),
  ADD CONSTRAINT "occurrence_investigations_completed" CHECK ("investigation_status" <> 'COMPLETED'
    OR ("completed_on" IS NOT NULL AND length(btrim(coalesce("result_summary", ''))) > 0)),
  ADD CONSTRAINT "occurrence_investigations_requested" CHECK ("investigation_status" NOT IN ('REQUESTED', 'IN_PROGRESS', 'COMPLETED')
    OR ("requested_on" IS NOT NULL AND length(btrim(coalesce("referred_to", ''))) > 0)),
  ADD CONSTRAINT "occurrence_investigations_dates" CHECK ("due_on" IS NULL OR "requested_on" IS NULL OR "due_on" >= "requested_on");

-- RF-066/RF-067: diagnóstico enviado ou aprovado precisa estar completo e fundamentado.
ALTER TABLE "occurrence_diagnoses"
  ADD CONSTRAINT "occurrence_diagnoses_complete" CHECK ("diagnosis_status" IN ('DRAFT', 'RETURNED') OR (
    "outcome" IS NOT NULL AND length(btrim(coalesce("conclusion", ''))) > 0 AND length(btrim(coalesce("basis", ''))) > 0
    AND ("outcome" = 'CONCLUSIVE' OR length(btrim(coalesce("inconclusive_reason", ''))) > 0)
    AND ((coalesce("prognosis_evolution", '') = '' AND coalesce("prognosis_consequences", '') = '') OR length(btrim(coalesce("prognosis_basis", ''))) > 0)
    AND "submitted_by_id" IS NOT NULL AND "submitted_at" IS NOT NULL)),
  ADD CONSTRAINT "occurrence_diagnoses_approved" CHECK ("diagnosis_status" NOT IN ('APPROVED', 'SUPERSEDED')
    OR ("approved_by_id" IS NOT NULL AND "approved_at" IS NOT NULL AND "approved_by_id" <> "submitted_by_id" AND length(btrim(coalesce("approver_registry", ''))) > 0));
CREATE UNIQUE INDEX "occurrence_diagnoses_one_approved" ON "occurrence_diagnoses" ("occurrence_id") WHERE "diagnosis_status" = 'APPROVED';
CREATE UNIQUE INDEX "occurrence_diagnoses_one_open" ON "occurrence_diagnoses" ("occurrence_id") WHERE "diagnosis_status" IN ('DRAFT', 'IN_REVIEW', 'RETURNED');
ALTER TABLE "diagnosis_reviews" ADD CONSTRAINT "diagnosis_reviews_returned_comments" CHECK ("decision" <> 'RETURNED' OR length(btrim(coalesce("comments", ''))) > 0);

ALTER TABLE "document_nonconformities"
  ADD CONSTRAINT "document_nonconformities_text" CHECK (length(btrim("title")) > 0 AND length(btrim("description")) > 0),
  ADD CONSTRAINT "document_nonconformities_resolved" CHECK ("nc_status" <> 'RESOLVED' OR (length(btrim(coalesce("resolution", ''))) > 0 AND "resolved_at" IS NOT NULL));

-- ═════════════ Funções ═════════════

-- Referências da ocorrência: tipo de irregularidade da lista certa; ponto e ocorrência anterior do mesmo empreendimento/componente.
CREATE OR REPLACE FUNCTION siigp_occurrence_refs() RETURNS trigger AS $$
DECLARE proj uuid; comp uuid; ok boolean; prev_comp uuid; prev_rec uuid;
BEGIN
  SELECT c."project_id", r."component_id" INTO proj, comp
    FROM "inspection_records" r JOIN "inspection_campaigns" c ON c."id" = r."campaign_id" WHERE r."id" = NEW."record_id";
  IF NEW."irregularity_type_id" IS NOT NULL THEN
    SELECT EXISTS (SELECT 1 FROM "option_items" o WHERE o."id" = NEW."irregularity_type_id" AND o."organization_id" = NEW."organization_id" AND o."list" = 'IRREGULARITY_TYPE') INTO ok;
    IF NOT ok THEN RAISE EXCEPTION 'integrity: tipo de irregularidade inválido' USING ERRCODE = '23514'; END IF;
  END IF;
  IF NEW."point_location_id" IS NOT NULL THEN
    SELECT EXISTS (SELECT 1 FROM "locations" l WHERE l."id" = NEW."point_location_id" AND l."project_id" = proj) INTO ok;
    IF NOT ok THEN RAISE EXCEPTION 'integrity: o ponto da ocorrência deve ser um local do mesmo empreendimento' USING ERRCODE = '23514'; END IF;
  END IF;
  IF NEW."previous_occurrence_id" IS NOT NULL THEN
    SELECT r."component_id", r."id" INTO prev_comp, prev_rec FROM "field_occurrences" o JOIN "inspection_records" r ON r."id" = o."record_id" WHERE o."id" = NEW."previous_occurrence_id";
    IF prev_comp IS DISTINCT FROM comp OR prev_rec = NEW."record_id" THEN
      RAISE EXCEPTION 'integrity: a ocorrência anterior deve ser do mesmo componente, em outra campanha' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

-- Documento (evidência, laudo da investigação) do mesmo empreendimento da ocorrência.
CREATE OR REPLACE FUNCTION siigp_occurrence_document() RETURNS trigger AS $$
DECLARE p1 uuid; p2 uuid; doc uuid;
BEGIN
  doc := (to_jsonb(NEW) ->> 'document_id')::uuid;
  IF doc IS NULL THEN RETURN NEW; END IF;
  SELECT c."project_id" INTO p1 FROM "field_occurrences" o JOIN "inspection_records" r ON r."id" = o."record_id" JOIN "inspection_campaigns" c ON c."id" = r."campaign_id"
    WHERE o."id" = NEW."occurrence_id" AND o."organization_id" = NEW."organization_id";
  SELECT "project_id" INTO p2 FROM "documents" WHERE "id" = doc AND "organization_id" = NEW."organization_id";
  IF p1 IS NULL OR p2 IS NULL OR p1 <> p2 THEN
    RAISE EXCEPTION 'integrity: o documento deve ser do mesmo empreendimento da ocorrência' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

-- RF-068: só profissional autorizado (revisor técnico com registro) aprova; aprovado não muda, só é substituído por revisão nova.
CREATE OR REPLACE FUNCTION siigp_diagnosis_integrity() RETURNS trigger AS $$
DECLARE ok boolean;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'integrity: diagnósticos não são apagados' USING ERRCODE = '23514';
  END IF;
  IF NEW."diagnosis_status" = 'APPROVED' AND (TG_OP = 'INSERT' OR OLD."diagnosis_status" <> 'APPROVED') THEN
    SELECT EXISTS (SELECT 1 FROM "users" u WHERE u."id" = NEW."approved_by_id" AND u."organization_id" = NEW."organization_id" AND u."technical_reviewer" AND u."status" = 'ACTIVE') INTO ok;
    IF NOT ok THEN RAISE EXCEPTION 'integrity: a aprovação exige um revisor técnico autorizado' USING ERRCODE = '23514'; END IF;
    IF TG_OP = 'UPDATE' AND OLD."diagnosis_status" <> 'IN_REVIEW' THEN
      RAISE EXCEPTION 'integrity: só um diagnóstico enviado para validação pode ser aprovado' USING ERRCODE = '23514';
    END IF;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF NEW."occurrence_id" <> OLD."occurrence_id" OR NEW."revision" <> OLD."revision" OR NEW."organization_id" <> OLD."organization_id" OR NEW."author_id" <> OLD."author_id" THEN
      RAISE EXCEPTION 'integrity: a identificação do diagnóstico não pode ser alterada' USING ERRCODE = '23514';
    END IF;
    IF OLD."diagnosis_status" IN ('IN_REVIEW', 'APPROVED', 'SUPERSEDED') AND (
      NEW."outcome" IS DISTINCT FROM OLD."outcome" OR NEW."conclusion" IS DISTINCT FROM OLD."conclusion" OR NEW."basis" IS DISTINCT FROM OLD."basis"
      OR NEW."inconclusive_reason" IS DISTINCT FROM OLD."inconclusive_reason" OR NEW."prognosis_evolution" IS DISTINCT FROM OLD."prognosis_evolution"
      OR NEW."prognosis_consequences" IS DISTINCT FROM OLD."prognosis_consequences" OR NEW."prognosis_basis" IS DISTINCT FROM OLD."prognosis_basis") THEN
      RAISE EXCEPTION 'integrity: diagnóstico em validação ou aprovado não pode ser alterado' USING ERRCODE = '23514';
    END IF;
    IF OLD."diagnosis_status" = 'APPROVED' AND NEW."diagnosis_status" NOT IN ('APPROVED', 'SUPERSEDED') THEN
      RAISE EXCEPTION 'integrity: diagnóstico aprovado só pode ser substituído por uma nova revisão' USING ERRCODE = '23514';
    END IF;
    IF OLD."diagnosis_status" = 'SUPERSEDED' AND NEW."diagnosis_status" <> 'SUPERSEDED' THEN
      RAISE EXCEPTION 'integrity: diagnóstico substituído não volta a valer' USING ERRCODE = '23514';
    END IF;
    IF OLD."diagnosis_status" IN ('APPROVED', 'SUPERSEDED') AND (NEW."approved_by_id" IS DISTINCT FROM OLD."approved_by_id" OR NEW."approved_at" IS DISTINCT FROM OLD."approved_at") THEN
      RAISE EXCEPTION 'integrity: a aprovação registrada não pode ser alterada' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION siigp_review_integrity() RETURNS trigger AS $$
DECLARE ok boolean;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'integrity: o registro de revisão não pode ser alterado nem apagado' USING ERRCODE = '23514';
  END IF;
  SELECT EXISTS (SELECT 1 FROM "users" u WHERE u."id" = NEW."reviewer_id" AND u."organization_id" = NEW."organization_id" AND u."technical_reviewer") INTO ok;
  IF NOT ok THEN RAISE EXCEPTION 'integrity: a revisão exige um revisor técnico autorizado' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

-- ═════════════ Gatilhos ═════════════
CREATE TRIGGER "field_occurrences_refs" BEFORE INSERT OR UPDATE ON "field_occurrences" FOR EACH ROW EXECUTE FUNCTION siigp_occurrence_refs();

CREATE TRIGGER "occurrence_classifications_occ" BEFORE INSERT OR UPDATE ON "occurrence_classifications" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('field_occurrences', 'occurrence_id');
CREATE TRIGGER "occurrence_classifications_cls" BEFORE INSERT OR UPDATE ON "occurrence_classifications" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('technical_classifications', 'classification_id');
CREATE TRIGGER "occurrence_norm_sections_occ" BEFORE INSERT OR UPDATE ON "occurrence_norm_sections" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('field_occurrences', 'occurrence_id');
CREATE TRIGGER "occurrence_norm_sections_sec" BEFORE INSERT OR UPDATE ON "occurrence_norm_sections" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('norm_sections', 'section_id');
CREATE TRIGGER "occurrence_documents_project" BEFORE INSERT OR UPDATE ON "occurrence_documents" FOR EACH ROW EXECUTE FUNCTION siigp_occurrence_document();
CREATE TRIGGER "occurrence_investigations_occ" BEFORE INSERT OR UPDATE ON "occurrence_investigations" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('field_occurrences', 'occurrence_id');
CREATE TRIGGER "occurrence_investigations_doc" BEFORE INSERT OR UPDATE ON "occurrence_investigations" FOR EACH ROW EXECUTE FUNCTION siigp_occurrence_document();
CREATE TRIGGER "occurrence_investigations_immutable" BEFORE UPDATE ON "occurrence_investigations" FOR EACH ROW EXECUTE FUNCTION siigp_cols_immutable('organization_id', 'occurrence_id', 'created_by_id', 'created_at');
CREATE TRIGGER "occurrence_investigations_no_delete" BEFORE DELETE ON "occurrence_investigations" FOR EACH ROW EXECUTE FUNCTION siigp_no_delete();

CREATE TRIGGER "occurrence_diagnoses_occ" BEFORE INSERT OR UPDATE ON "occurrence_diagnoses" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('field_occurrences', 'occurrence_id');
CREATE TRIGGER "occurrence_diagnoses_integrity" BEFORE INSERT OR UPDATE OR DELETE ON "occurrence_diagnoses" FOR EACH ROW EXECUTE FUNCTION siigp_diagnosis_integrity();
CREATE TRIGGER "diagnosis_reviews_integrity" BEFORE INSERT OR UPDATE OR DELETE ON "diagnosis_reviews" FOR EACH ROW EXECUTE FUNCTION siigp_review_integrity();
CREATE TRIGGER "diagnosis_reviews_same_org" BEFORE INSERT ON "diagnosis_reviews" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('occurrence_diagnoses', 'diagnosis_id');

CREATE TRIGGER "document_nonconformities_project_same_org" BEFORE INSERT OR UPDATE OF "project_id", "organization_id" ON "document_nonconformities" FOR EACH ROW EXECUTE FUNCTION siigp_project_same_org();
CREATE TRIGGER "document_nonconformities_project_immutable" BEFORE UPDATE OF "project_id" ON "document_nonconformities" FOR EACH ROW EXECUTE FUNCTION siigp_project_immutable();
CREATE TRIGGER "document_nonconformities_document" BEFORE INSERT OR UPDATE ON "document_nonconformities" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_project('documents', 'document_id');
CREATE TRIGGER "document_nonconformities_requirement" BEFORE INSERT OR UPDATE ON "document_nonconformities" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_project('document_requirements', 'requirement_id');
CREATE TRIGGER "document_nonconformities_campaign" BEFORE INSERT OR UPDATE ON "document_nonconformities" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_project('inspection_campaigns', 'campaign_id');
CREATE TRIGGER "document_nonconformities_section" BEFORE INSERT OR UPDATE ON "document_nonconformities" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('norm_sections', 'norm_section_id');
CREATE TRIGGER "document_nonconformities_no_delete" BEFORE DELETE ON "document_nonconformities" FOR EACH ROW EXECUTE FUNCTION siigp_no_delete();
