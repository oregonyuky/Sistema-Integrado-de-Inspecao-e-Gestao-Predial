-- MOD-11 — regras do plano de ação garantidas no banco.

-- ═════════════ Autoria ═════════════
ALTER TABLE "action_plans" ADD CONSTRAINT "action_plans_created_by_fk" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "action_plans" ADD CONSTRAINT "action_plans_updated_by_fk" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "action_items" ADD CONSTRAINT "action_items_created_by_fk" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "action_items" ADD CONSTRAINT "action_items_updated_by_fk" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "action_items" ADD CONSTRAINT "action_items_validated_by_fk" FOREIGN KEY ("validated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "action_items" ADD CONSTRAINT "action_items_validation_requested_by_fk" FOREIGN KEY ("validation_requested_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "action_evidences" ADD CONSTRAINT "action_evidences_created_by_fk" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "action_reinspections" ADD CONSTRAINT "action_reinspections_created_by_fk" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;

-- ═════════════ Códigos públicos ═════════════
CREATE TRIGGER "action_plans_public_code" BEFORE INSERT OR UPDATE ON "action_plans" FOR EACH ROW EXECUTE FUNCTION siigp_public_code('PLA-');
CREATE TRIGGER "action_items_public_code" BEFORE INSERT OR UPDATE ON "action_items" FOR EACH ROW EXECUTE FUNCTION siigp_public_code('ACT-');
ALTER TABLE "action_plans" ADD CONSTRAINT "action_plans_public_code_format" CHECK ("public_code" ~ '^PLA-[0-9]{6,}$');
ALTER TABLE "action_items" ADD CONSTRAINT "action_items_public_code_format" CHECK ("public_code" ~ '^ACT-[0-9]{6,}$');

-- ═════════════ Conteúdo obrigatório e coerência de estados ═════════════
ALTER TABLE "action_plans" ADD CONSTRAINT "action_plans_title_ck" CHECK (length(btrim("title")) > 0);
ALTER TABLE "action_items" ADD CONSTRAINT "action_items_title_ck" CHECK (length(btrim("title")) > 0);
-- RF-130: motivo da intervenção.
ALTER TABLE "action_items" ADD CONSTRAINT "action_items_justification_ck" CHECK (length(btrim("justification")) > 0);
ALTER TABLE "action_items" ADD CONSTRAINT "action_items_blocked_ck" CHECK ("execution_status" <> 'BLOCKED' OR length(btrim(coalesce("blocked_reason", ''))) > 0);
ALTER TABLE "action_items" ADD CONSTRAINT "action_items_done_ck" CHECK ("execution_status" <> 'DONE' OR "completed_at" IS NOT NULL);
-- RF-135: ação que exige validação só é encerrada com aprovação registrada.
ALTER TABLE "action_items" ADD CONSTRAINT "action_items_close_needs_approval_ck"
  CHECK ("execution_status" <> 'DONE' OR NOT "requires_validation" OR ("validation_status" = 'APPROVED' AND "validated_by_id" IS NOT NULL AND "validated_at" IS NOT NULL));
ALTER TABLE "action_items" ADD CONSTRAINT "action_items_review_ck"
  CHECK ("validation_status" NOT IN ('APPROVED', 'REJECTED') OR ("validated_by_id" IS NOT NULL AND "validated_at" IS NOT NULL));
ALTER TABLE "action_items" ADD CONSTRAINT "action_items_reject_note_ck"
  CHECK ("validation_status" <> 'REJECTED' OR length(btrim(coalesce("validation_note", ''))) > 0);
ALTER TABLE "action_items" ADD CONSTRAINT "action_items_requested_ck"
  CHECK ("validation_status" = 'NOT_REQUESTED' OR ("validation_requested_at" IS NOT NULL AND "validation_requested_by_id" IS NOT NULL));
ALTER TABLE "action_evidences" ADD CONSTRAINT "action_evidences_description_ck" CHECK (length(btrim("description")) > 0);
ALTER TABLE "action_evidences" ADD CONSTRAINT "action_evidences_file_ck"
  CHECK (("storage_key" IS NULL) = ("file_name" IS NULL) AND ("storage_key" IS NULL) = ("sha256" IS NULL));
ALTER TABLE "action_reinspections" ADD CONSTRAINT "action_reinspections_notes_ck" CHECK (length(btrim("notes")) > 0);

-- ═════════════ Mesma organização / mesmo empreendimento ═════════════
CREATE TRIGGER "action_plans_project" BEFORE INSERT OR UPDATE ON "action_plans" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('projects', 'project_id');
CREATE TRIGGER "action_plans_campaign" BEFORE INSERT OR UPDATE ON "action_plans" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_project('inspection_campaigns', 'campaign_id');
CREATE TRIGGER "action_plans_immutable" BEFORE UPDATE ON "action_plans" FOR EACH ROW EXECUTE FUNCTION siigp_cols_immutable('organization_id', 'project_id', 'created_by_id', 'created_at');

CREATE OR REPLACE FUNCTION siigp_action_refs() RETURNS trigger AS $$
DECLARE plan_proj uuid; plan_org uuid; occ_proj uuid; rec_occ uuid; resp_org uuid;
BEGIN
  SELECT "project_id", "organization_id" INTO plan_proj, plan_org FROM "action_plans" WHERE "id" = NEW."plan_id";
  IF plan_org IS DISTINCT FROM NEW."organization_id" THEN
    RAISE EXCEPTION 'integrity: plano inexistente ou de outra organização' USING ERRCODE = '23514';
  END IF;
  SELECT c."project_id" INTO occ_proj FROM "field_occurrences" o
    JOIN "inspection_records" r ON r."id" = o."record_id" JOIN "inspection_campaigns" c ON c."id" = r."campaign_id"
    WHERE o."id" = NEW."occurrence_id" AND o."organization_id" = NEW."organization_id";
  IF occ_proj IS DISTINCT FROM plan_proj THEN
    RAISE EXCEPTION 'integrity: a ocorrência da ação deve ser do mesmo empreendimento do plano' USING ERRCODE = '23514';
  END IF;
  IF NEW."recommendation_id" IS NOT NULL THEN
    SELECT "occurrence_id" INTO rec_occ FROM "technical_recommendations" WHERE "id" = NEW."recommendation_id" AND "organization_id" = NEW."organization_id";
    IF rec_occ IS DISTINCT FROM NEW."occurrence_id" THEN
      RAISE EXCEPTION 'integrity: a recomendação deve ser da ocorrência da ação' USING ERRCODE = '23514';
    END IF;
  END IF;
  SELECT "organization_id" INTO resp_org FROM "project_responsibles" WHERE "id" = NEW."responsible_id";
  IF resp_org IS DISTINCT FROM NEW."organization_id" THEN
    RAISE EXCEPTION 'integrity: responsável inexistente ou de outra organização' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER "action_items_refs" BEFORE INSERT OR UPDATE ON "action_items" FOR EACH ROW EXECUTE FUNCTION siigp_action_refs();
CREATE TRIGGER "action_items_immutable" BEFORE UPDATE ON "action_items" FOR EACH ROW
  EXECUTE FUNCTION siigp_cols_immutable('organization_id', 'plan_id', 'occurrence_id', 'recommendation_id', 'created_by_id', 'created_at');

-- RF-133: só um revisor técnico ativo aprova ou devolve; ação encerrada não muda mais.
CREATE OR REPLACE FUNCTION siigp_action_lock() RETURNS trigger AS $$
DECLARE ok boolean;
BEGIN
  IF OLD."execution_status" = 'DONE' AND (to_jsonb(NEW) - 'status' - 'updated_at' - 'updated_by_id') IS DISTINCT FROM (to_jsonb(OLD) - 'status' - 'updated_at' - 'updated_by_id') THEN
    RAISE EXCEPTION 'integrity: ação encerrada não pode ser alterada' USING ERRCODE = '23514';
  END IF;
  IF NEW."validation_status" IN ('APPROVED', 'REJECTED') AND (NEW."validation_status" IS DISTINCT FROM OLD."validation_status" OR NEW."validated_by_id" IS DISTINCT FROM OLD."validated_by_id") THEN
    SELECT EXISTS (SELECT 1 FROM "users" u WHERE u."id" = NEW."validated_by_id" AND u."organization_id" = NEW."organization_id" AND u."technical_reviewer" AND u."status" = 'ACTIVE') INTO ok;
    IF NOT ok THEN RAISE EXCEPTION 'integrity: a validação da execução exige um profissional autorizado (revisor técnico)' USING ERRCODE = '23514'; END IF;
  END IF;
  -- Aprovação é definitiva; a exigência de validação não pode ser retirada depois de pedida.
  IF OLD."validation_status" = 'APPROVED' AND NEW."validation_status" <> 'APPROVED' THEN
    RAISE EXCEPTION 'integrity: a aprovação registrada não pode ser desfeita' USING ERRCODE = '23514';
  END IF;
  IF OLD."requires_validation" AND NOT NEW."requires_validation" AND OLD."validation_status" <> 'NOT_REQUESTED' THEN
    RAISE EXCEPTION 'integrity: a exigência de validação não pode ser retirada depois de pedida' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER "action_items_lock" BEFORE UPDATE ON "action_items" FOR EACH ROW EXECUTE FUNCTION siigp_action_lock();
CREATE OR REPLACE FUNCTION siigp_action_insert() RETURNS trigger AS $$
BEGIN
  IF NEW."validation_status" <> 'NOT_REQUESTED' OR NEW."execution_status" = 'DONE' THEN
    RAISE EXCEPTION 'integrity: a ação nasce sem validação e sem encerramento' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER "action_items_insert_state" BEFORE INSERT ON "action_items" FOR EACH ROW EXECUTE FUNCTION siigp_action_insert();

-- Evidências: só a situação (ativa/oculta) muda. Reinspeções: só acréscimo.
CREATE TRIGGER "action_evidences_action" BEFORE INSERT ON "action_evidences" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('action_items', 'action_id');
CREATE TRIGGER "action_evidences_immutable" BEFORE UPDATE ON "action_evidences" FOR EACH ROW
  EXECUTE FUNCTION siigp_cols_immutable('organization_id', 'action_id', 'description', 'file_name', 'mime_type', 'size_bytes', 'sha256', 'storage_key', 'created_by_id', 'created_at');
CREATE TRIGGER "action_reinspections_action" BEFORE INSERT ON "action_reinspections" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('action_items', 'action_id');
CREATE TRIGGER "action_reinspections_append_only" BEFORE UPDATE OR DELETE ON "action_reinspections" FOR EACH ROW EXECUTE FUNCTION siigp_append_only();

CREATE TRIGGER "action_plans_no_delete" BEFORE DELETE ON "action_plans" FOR EACH ROW EXECUTE FUNCTION siigp_no_delete();
CREATE TRIGGER "action_items_no_delete" BEFORE DELETE ON "action_items" FOR EACH ROW EXECUTE FUNCTION siigp_no_delete();
CREATE TRIGGER "action_evidences_no_delete" BEFORE DELETE ON "action_evidences" FOR EACH ROW EXECUTE FUNCTION siigp_no_delete();
