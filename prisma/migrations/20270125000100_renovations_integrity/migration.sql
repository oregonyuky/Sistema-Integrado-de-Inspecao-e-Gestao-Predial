-- MOD-10 — regras do plano de reforma garantidas no banco.

ALTER TABLE "renovations" ADD CONSTRAINT "renovations_created_by_fk" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "renovations" ADD CONSTRAINT "renovations_updated_by_fk" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "renovations" ADD CONSTRAINT "renovations_acceptance_by_fk" FOREIGN KEY ("acceptance_recorded_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "renovation_responsibles" ADD CONSTRAINT "renovation_responsibles_created_by_fk" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "renovation_documents" ADD CONSTRAINT "renovation_documents_created_by_fk" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "renovation_proposals" ADD CONSTRAINT "renovation_proposals_created_by_fk" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "renovation_progress" ADD CONSTRAINT "renovation_progress_created_by_fk" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "renovation_evidences" ADD CONSTRAINT "renovation_evidences_created_by_fk" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;

CREATE TRIGGER "renovations_public_code" BEFORE INSERT OR UPDATE ON "renovations" FOR EACH ROW EXECUTE FUNCTION siigp_public_code('REF-');
ALTER TABLE "renovations" ADD CONSTRAINT "renovations_public_code_format" CHECK ("public_code" ~ '^REF-[0-9]{6,}$');
ALTER TABLE "renovations" ADD CONSTRAINT "renovations_text_ck" CHECK (length(btrim("title")) > 0 AND length(btrim("need")) > 0);
ALTER TABLE "renovations" ADD CONSTRAINT "renovations_cancel_ck" CHECK ("phase" <> 'CANCELLED' OR length(btrim(coalesce("cancel_reason", ''))) > 0);
-- RF-124: entrega só com aceite registrado.
ALTER TABLE "renovations" ADD CONSTRAINT "renovations_delivery_ck" CHECK ("phase" <> 'DELIVERED' OR (
  "accepted_at" IS NOT NULL AND length(btrim(coalesce("accepted_by_name", ''))) > 0 AND "acceptance_recorded_by_id" IS NOT NULL));

ALTER TABLE "renovation_responsibles" ADD CONSTRAINT "renovation_responsibles_doc_ck" CHECK ("document_kind" IN ('ART', 'RRT', 'TRT') AND length(btrim("document_number")) > 0);
ALTER TABLE "renovation_proposals" ADD CONSTRAINT "renovation_proposals_values_ck" CHECK (
  length(btrim("supplier")) > 0 AND length(btrim("technical_summary")) > 0 AND "price" >= 0 AND "duration_days" BETWEEN 1 AND 3650
  AND ("technical_score" IS NULL OR "technical_score" BETWEEN 0 AND 10) AND ("warranty_months" IS NULL OR "warranty_months" BETWEEN 0 AND 600));
ALTER TABLE "renovation_proposals" ADD CONSTRAINT "renovation_proposals_selected_ck" CHECK (NOT "selected" OR (length(btrim(coalesce("selection_reason", ''))) > 0 AND "status" = 'ACTIVE'));
CREATE UNIQUE INDEX "renovation_proposals_one_selected" ON "renovation_proposals" ("renovation_id") WHERE "selected";
ALTER TABLE "renovation_stages" ADD CONSTRAINT "renovation_stages_ck" CHECK (
  length(btrim("name")) > 0 AND "planned_end" >= "planned_start" AND "weight" > 0 AND "progress_pct" BETWEEN 0 AND 100
  AND ("actual_end" IS NULL OR ("actual_start" IS NOT NULL AND "actual_end" >= "actual_start")));
ALTER TABLE "renovation_budget_items" ADD CONSTRAINT "renovation_budget_items_ck" CHECK (
  length(btrim("description")) > 0 AND ("estimated_cost" IS NULL OR "estimated_cost" >= 0) AND ("contracted_cost" IS NULL OR "contracted_cost" >= 0)
  AND ("estimated_cost" IS NOT NULL OR "contracted_cost" IS NOT NULL));
ALTER TABLE "renovation_progress" ADD CONSTRAINT "renovation_progress_ck" CHECK ("progress_pct" BETWEEN 0 AND 100 AND length(btrim("notes")) > 0);
ALTER TABLE "renovation_evidences" ADD CONSTRAINT "renovation_evidences_ck" CHECK (length(btrim("description")) > 0);

-- Mesma organização / mesmo empreendimento
CREATE TRIGGER "renovations_project" BEFORE INSERT ON "renovations" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('projects', 'project_id');
CREATE TRIGGER "renovations_immutable" BEFORE UPDATE ON "renovations" FOR EACH ROW EXECUTE FUNCTION siigp_cols_immutable('organization_id', 'project_id', 'created_by_id', 'created_at');
CREATE TRIGGER "renovation_recommendations_renovation" BEFORE INSERT ON "renovation_recommendations" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('renovations', 'renovation_id');
CREATE OR REPLACE FUNCTION siigp_renovation_rec_project() RETURNS trigger AS $$
DECLARE p1 uuid; p2 uuid;
BEGIN
  SELECT "project_id" INTO p1 FROM "renovations" WHERE "id" = NEW."renovation_id";
  SELECT c."project_id" INTO p2 FROM "technical_recommendations" t JOIN "field_occurrences" o ON o."id" = t."occurrence_id"
    JOIN "inspection_records" r ON r."id" = o."record_id" JOIN "inspection_campaigns" c ON c."id" = r."campaign_id"
    WHERE t."id" = NEW."recommendation_id" AND t."organization_id" = NEW."organization_id";
  IF p1 IS NULL OR p2 IS NULL OR p1 <> p2 THEN RAISE EXCEPTION 'integrity: a recomendação deve ser do mesmo empreendimento da reforma' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER "renovation_recommendations_project" BEFORE INSERT ON "renovation_recommendations" FOR EACH ROW EXECUTE FUNCTION siigp_renovation_rec_project();
CREATE TRIGGER "renovation_responsibles_renovation" BEFORE INSERT ON "renovation_responsibles" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('renovations', 'renovation_id');
CREATE TRIGGER "renovation_responsibles_resp" BEFORE INSERT ON "renovation_responsibles" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('project_responsibles', 'responsible_id');
CREATE TRIGGER "renovation_responsibles_doc" BEFORE INSERT ON "renovation_responsibles" FOR EACH ROW EXECUTE FUNCTION siigp_child_same_project('renovations', 'renovation_id', 'documents', 'document_id');
CREATE TRIGGER "renovation_documents_doc" BEFORE INSERT ON "renovation_documents" FOR EACH ROW EXECUTE FUNCTION siigp_child_same_project('renovations', 'renovation_id', 'documents', 'document_id');
CREATE TRIGGER "renovation_proposals_renovation" BEFORE INSERT ON "renovation_proposals" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('renovations', 'renovation_id');
CREATE TRIGGER "renovation_proposals_doc" BEFORE INSERT OR UPDATE ON "renovation_proposals" FOR EACH ROW EXECUTE FUNCTION siigp_child_same_project('renovations', 'renovation_id', 'documents', 'document_id');
CREATE TRIGGER "renovation_stages_renovation" BEFORE INSERT ON "renovation_stages" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('renovations', 'renovation_id');
CREATE TRIGGER "renovation_budget_items_renovation" BEFORE INSERT ON "renovation_budget_items" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('renovations', 'renovation_id');

-- A etapa do orçamento e do apontamento é da mesma reforma.
CREATE OR REPLACE FUNCTION siigp_renovation_stage_match() RETURNS trigger AS $$
DECLARE r uuid;
BEGIN
  IF NEW."stage_id" IS NULL THEN RETURN NEW; END IF;
  SELECT "renovation_id" INTO r FROM "renovation_stages" WHERE "id" = NEW."stage_id";
  IF r IS DISTINCT FROM NEW."renovation_id" THEN RAISE EXCEPTION 'integrity: a etapa deve ser da mesma reforma' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER "renovation_budget_items_stage" BEFORE INSERT OR UPDATE ON "renovation_budget_items" FOR EACH ROW EXECUTE FUNCTION siigp_renovation_stage_match();
CREATE TRIGGER "renovation_progress_stage" BEFORE INSERT ON "renovation_progress" FOR EACH ROW EXECUTE FUNCTION siigp_renovation_stage_match();

-- Reforma entregue não muda mais (só a situação do registro).
CREATE OR REPLACE FUNCTION siigp_renovation_lock() RETURNS trigger AS $$
BEGIN
  IF OLD."phase" IN ('DELIVERED', 'CANCELLED') AND (to_jsonb(NEW) - 'status' - 'updated_at' - 'updated_by_id') IS DISTINCT FROM (to_jsonb(OLD) - 'status' - 'updated_at' - 'updated_by_id') THEN
    RAISE EXCEPTION 'integrity: reforma entregue ou cancelada não pode ser alterada' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER "renovations_lock" BEFORE UPDATE ON "renovations" FOR EACH ROW EXECUTE FUNCTION siigp_renovation_lock();

-- Apontamentos e evidências: só acréscimo. Registros principais: sem exclusão.
CREATE TRIGGER "renovation_progress_append_only" BEFORE UPDATE OR DELETE ON "renovation_progress" FOR EACH ROW EXECUTE FUNCTION siigp_append_only();
CREATE TRIGGER "renovation_evidences_progress" BEFORE INSERT ON "renovation_evidences" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('renovation_progress', 'progress_id');
CREATE TRIGGER "renovation_evidences_append_only" BEFORE UPDATE OR DELETE ON "renovation_evidences" FOR EACH ROW EXECUTE FUNCTION siigp_append_only();
CREATE TRIGGER "renovations_no_delete" BEFORE DELETE ON "renovations" FOR EACH ROW EXECUTE FUNCTION siigp_no_delete();
CREATE TRIGGER "renovation_proposals_no_delete" BEFORE DELETE ON "renovation_proposals" FOR EACH ROW EXECUTE FUNCTION siigp_no_delete();
CREATE TRIGGER "renovation_responsibles_no_delete" BEFORE DELETE ON "renovation_responsibles" FOR EACH ROW EXECUTE FUNCTION siigp_no_delete();
