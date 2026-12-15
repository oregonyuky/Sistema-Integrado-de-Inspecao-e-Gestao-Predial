-- MOD-09 — regras do plano de manutenção garantidas no banco.

ALTER TABLE "maintenance_plans" ADD CONSTRAINT "maintenance_plans_created_by_fk" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "maintenance_plans" ADD CONSTRAINT "maintenance_plans_updated_by_fk" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "maintenance_activities" ADD CONSTRAINT "maintenance_activities_created_by_fk" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "maintenance_activities" ADD CONSTRAINT "maintenance_activities_updated_by_fk" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "maintenance_executions" ADD CONSTRAINT "maintenance_executions_created_by_fk" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "maintenance_evidences" ADD CONSTRAINT "maintenance_evidences_created_by_fk" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "maintenance_plan_revisions" ADD CONSTRAINT "maintenance_plan_revisions_created_by_fk" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;

CREATE TRIGGER "maintenance_plans_public_code" BEFORE INSERT OR UPDATE ON "maintenance_plans" FOR EACH ROW EXECUTE FUNCTION siigp_public_code('PMP-');
CREATE TRIGGER "maintenance_activities_public_code" BEFORE INSERT OR UPDATE ON "maintenance_activities" FOR EACH ROW EXECUTE FUNCTION siigp_public_code('MNT-');
ALTER TABLE "maintenance_plans" ADD CONSTRAINT "maintenance_plans_public_code_format" CHECK ("public_code" ~ '^PMP-[0-9]{6,}$');
ALTER TABLE "maintenance_activities" ADD CONSTRAINT "maintenance_activities_public_code_format" CHECK ("public_code" ~ '^MNT-[0-9]{6,}$');

-- Conteúdo obrigatório e coerência
ALTER TABLE "maintenance_plans" ADD CONSTRAINT "maintenance_plans_title_ck" CHECK (length(btrim("title")) > 0);
ALTER TABLE "maintenance_plans" ADD CONSTRAINT "maintenance_plans_horizon_ck" CHECK ("horizon_months" BETWEEN 1 AND 120);
ALTER TABLE "maintenance_activities" ADD CONSTRAINT "maintenance_activities_target_ck" CHECK (num_nonnulls("system_id", "component_id") = 1);
ALTER TABLE "maintenance_activities" ADD CONSTRAINT "maintenance_activities_frequency_ck"
  CHECK (("frequency_unit" = 'ONCE' AND "frequency_value" IS NULL) OR ("frequency_unit" <> 'ONCE' AND "frequency_value" BETWEEN 1 AND 1000));
ALTER TABLE "maintenance_activities" ADD CONSTRAINT "maintenance_activities_text_ck"
  CHECK (length(btrim("title")) > 0 AND length(btrim("periodicity_basis")) > 0 AND length(btrim("procedure")) > 0 AND length(btrim("verification")) > 0);
ALTER TABLE "maintenance_activities" ADD CONSTRAINT "maintenance_activities_cost_ck" CHECK ("estimated_cost" IS NULL OR "estimated_cost" >= 0);
ALTER TABLE "maintenance_executions" ADD CONSTRAINT "maintenance_executions_cost_ck" CHECK ("actual_cost" IS NULL OR "actual_cost" >= 0);
ALTER TABLE "maintenance_executions" ADD CONSTRAINT "maintenance_executions_by_ck" CHECK (length(btrim("executed_by")) > 0);
ALTER TABLE "maintenance_executions" ADD CONSTRAINT "maintenance_executions_void_ck" CHECK ("status" = 'ACTIVE' OR length(btrim(coalesce("void_reason", ''))) > 0);
CREATE UNIQUE INDEX "maintenance_executions_one_per_due" ON "maintenance_executions" ("activity_id", "due_date") WHERE "status" = 'ACTIVE';
ALTER TABLE "maintenance_evidences" ADD CONSTRAINT "maintenance_evidences_description_ck" CHECK (length(btrim("description")) > 0);
ALTER TABLE "maintenance_evidences" ADD CONSTRAINT "maintenance_evidences_file_ck" CHECK (("storage_key" IS NULL) = ("file_name" IS NULL) AND ("storage_key" IS NULL) = ("sha256" IS NULL));
ALTER TABLE "maintenance_plan_revisions" ADD CONSTRAINT "maintenance_plan_revisions_reason_ck" CHECK (length(btrim("reason")) > 0 AND "version" >= 1);
ALTER TABLE "maintenance_plan_revisions" ADD CONSTRAINT "maintenance_plan_revisions_snapshot_ck" CHECK (jsonb_typeof("snapshot") = 'object');

-- Mesma organização / mesmo empreendimento
CREATE TRIGGER "maintenance_plans_project" BEFORE INSERT ON "maintenance_plans" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('projects', 'project_id');
CREATE TRIGGER "maintenance_plans_immutable" BEFORE UPDATE ON "maintenance_plans" FOR EACH ROW EXECUTE FUNCTION siigp_cols_immutable('organization_id', 'project_id', 'created_by_id', 'created_at');
CREATE TRIGGER "maintenance_activities_plan" BEFORE INSERT ON "maintenance_activities" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('maintenance_plans', 'plan_id');
CREATE TRIGGER "maintenance_activities_component" BEFORE INSERT OR UPDATE ON "maintenance_activities" FOR EACH ROW EXECUTE FUNCTION siigp_child_same_project('maintenance_plans', 'plan_id', 'components', 'component_id');
CREATE TRIGGER "maintenance_activities_responsible" BEFORE INSERT OR UPDATE ON "maintenance_activities" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('project_responsibles', 'responsible_id');
CREATE TRIGGER "maintenance_activities_system" BEFORE INSERT OR UPDATE ON "maintenance_activities" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('catalog_items', 'system_id');
CREATE TRIGGER "maintenance_activities_immutable" BEFORE UPDATE ON "maintenance_activities" FOR EACH ROW EXECUTE FUNCTION siigp_cols_immutable('organization_id', 'plan_id', 'created_by_id', 'created_at');

CREATE OR REPLACE FUNCTION siigp_maintenance_system_kind() RETURNS trigger AS $$
DECLARE k catalog_item_kind;
BEGIN
  IF NEW."system_id" IS NULL THEN RETURN NEW; END IF;
  SELECT "kind" INTO k FROM "catalog_items" WHERE "id" = NEW."system_id";
  IF k IS DISTINCT FROM 'SYSTEM' THEN RAISE EXCEPTION 'integrity: a atividade por sistema deve apontar para um sistema do catálogo' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER "maintenance_activities_system_kind" BEFORE INSERT OR UPDATE ON "maintenance_activities" FOR EACH ROW EXECUTE FUNCTION siigp_maintenance_system_kind();

CREATE OR REPLACE FUNCTION siigp_maintenance_doc_project() RETURNS trigger AS $$
DECLARE p1 uuid; p2 uuid;
BEGIN
  SELECT p."project_id" INTO p1 FROM "maintenance_activities" a JOIN "maintenance_plans" p ON p."id" = a."plan_id" WHERE a."id" = NEW."activity_id" AND a."organization_id" = NEW."organization_id";
  SELECT "project_id" INTO p2 FROM "documents" WHERE "id" = NEW."document_id" AND "organization_id" = NEW."organization_id";
  IF p1 IS NULL OR p2 IS NULL OR p1 <> p2 THEN RAISE EXCEPTION 'integrity: o documento deve ser do mesmo empreendimento do plano' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER "maintenance_activity_documents_project" BEFORE INSERT ON "maintenance_activity_documents" FOR EACH ROW EXECUTE FUNCTION siigp_maintenance_doc_project();
CREATE TRIGGER "maintenance_activity_norms_activity" BEFORE INSERT ON "maintenance_activity_norms" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('maintenance_activities', 'activity_id');
CREATE TRIGGER "maintenance_activity_norms_section" BEFORE INSERT ON "maintenance_activity_norms" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('norm_sections', 'norm_section_id');

-- Execuções: só a anulação (com motivo) muda; evidências e versões publicadas não mudam.
CREATE TRIGGER "maintenance_executions_activity" BEFORE INSERT ON "maintenance_executions" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('maintenance_activities', 'activity_id');
CREATE TRIGGER "maintenance_executions_immutable" BEFORE UPDATE ON "maintenance_executions" FOR EACH ROW
  EXECUTE FUNCTION siigp_cols_immutable('organization_id', 'activity_id', 'due_date', 'executed_on', 'executed_by', 'notes', 'actual_cost', 'created_by_id', 'created_at');
CREATE TRIGGER "maintenance_evidences_execution" BEFORE INSERT ON "maintenance_evidences" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('maintenance_executions', 'execution_id');
CREATE TRIGGER "maintenance_evidences_append_only" BEFORE UPDATE OR DELETE ON "maintenance_evidences" FOR EACH ROW EXECUTE FUNCTION siigp_append_only();
CREATE TRIGGER "maintenance_plan_revisions_plan" BEFORE INSERT ON "maintenance_plan_revisions" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('maintenance_plans', 'plan_id');
CREATE TRIGGER "maintenance_plan_revisions_campaign" BEFORE INSERT ON "maintenance_plan_revisions" FOR EACH ROW EXECUTE FUNCTION siigp_child_same_project('maintenance_plans', 'plan_id', 'inspection_campaigns', 'campaign_id');
CREATE TRIGGER "maintenance_plan_revisions_intervention" BEFORE INSERT ON "maintenance_plan_revisions" FOR EACH ROW EXECUTE FUNCTION siigp_child_same_project('maintenance_plans', 'plan_id', 'interventions', 'intervention_id');
CREATE TRIGGER "maintenance_plan_revisions_append_only" BEFORE UPDATE OR DELETE ON "maintenance_plan_revisions" FOR EACH ROW EXECUTE FUNCTION siigp_append_only();

CREATE TRIGGER "maintenance_plans_no_delete" BEFORE DELETE ON "maintenance_plans" FOR EACH ROW EXECUTE FUNCTION siigp_no_delete();
CREATE TRIGGER "maintenance_activities_no_delete" BEFORE DELETE ON "maintenance_activities" FOR EACH ROW EXECUTE FUNCTION siigp_no_delete();
CREATE TRIGGER "maintenance_executions_no_delete" BEFORE DELETE ON "maintenance_executions" FOR EACH ROW EXECUTE FUNCTION siigp_no_delete();
