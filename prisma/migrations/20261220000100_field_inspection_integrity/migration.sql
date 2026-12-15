-- MOD-04 – regras de integridade do aplicativo de inspeção em campo (garantidas também no banco).

-- ═════════════ Autoria (RF-052): referências a usuários ═════════════
ALTER TABLE "inspection_campaigns" ADD CONSTRAINT "inspection_campaigns_created_by_fk" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "inspection_campaigns" ADD CONSTRAINT "inspection_campaigns_updated_by_fk" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "inspection_records" ADD CONSTRAINT "inspection_records_created_by_fk" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "inspection_records" ADD CONSTRAINT "inspection_records_updated_by_fk" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "criterion_answers" ADD CONSTRAINT "criterion_answers_created_by_fk" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "criterion_answers" ADD CONSTRAINT "criterion_answers_updated_by_fk" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "field_occurrences" ADD CONSTRAINT "field_occurrences_created_by_fk" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "field_occurrences" ADD CONSTRAINT "field_occurrences_updated_by_fk" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "field_measurements" ADD CONSTRAINT "field_measurements_created_by_fk" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "field_measurements" ADD CONSTRAINT "field_measurements_updated_by_fk" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "field_photos" ADD CONSTRAINT "field_photos_created_by_fk" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "photo_annotations" ADD CONSTRAINT "photo_annotations_created_by_fk" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "field_audios" ADD CONSTRAINT "field_audios_created_by_fk" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "field_audios" ADD CONSTRAINT "field_audios_updated_by_fk" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "field_audios" ADD CONSTRAINT "field_audios_reviewed_by_fk" FOREIGN KEY ("transcript_reviewed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "environment_readings" ADD CONSTRAINT "environment_readings_created_by_fk" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "environment_readings" ADD CONSTRAINT "environment_readings_updated_by_fk" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "access_limitations" ADD CONSTRAINT "access_limitations_created_by_fk" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "access_limitations" ADD CONSTRAINT "access_limitations_updated_by_fk" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "sync_operations" ADD CONSTRAINT "sync_operations_user_fk" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "sync_conflicts" ADD CONSTRAINT "sync_conflicts_submitted_by_fk" FOREIGN KEY ("submitted_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "sync_conflicts" ADD CONSTRAINT "sync_conflicts_resolved_by_fk" FOREIGN KEY ("resolved_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;

-- ═════════════ Regras de preenchimento ═════════════
ALTER TABLE "inspection_campaigns"
  ADD CONSTRAINT "inspection_campaigns_dates" CHECK ("planned_end" >= "planned_start"),
  ADD CONSTRAINT "inspection_campaigns_text" CHECK (length(btrim("title")) > 0 AND length(btrim("scope_description")) > 0),
  ADD CONSTRAINT "inspection_campaigns_cancel_reason" CHECK ("campaign_status" <> 'CANCELLED' OR length(btrim(coalesce("cancel_reason", ''))) > 0);
ALTER TABLE "campaign_scope_areas"
  ADD CONSTRAINT "campaign_scope_areas_one_target" CHECK (("building_id" IS NULL) <> ("location_id" IS NULL));
CREATE UNIQUE INDEX "campaign_scope_areas_building_uq" ON "campaign_scope_areas" ("campaign_id", "building_id") WHERE "building_id" IS NOT NULL;
CREATE UNIQUE INDEX "campaign_scope_areas_location_uq" ON "campaign_scope_areas" ("campaign_id", "location_id") WHERE "location_id" IS NOT NULL;

-- RF-046 / RF-045 / RF-047: parcial exige partes avaliadas e limitações; inacessível e não aplicável exigem justificativa.
ALTER TABLE "inspection_records"
  ADD CONSTRAINT "inspection_records_partial" CHECK ("coverage" <> 'PARTIAL'
    OR (length(btrim(coalesce("evaluated_parts", ''))) > 0 AND length(btrim(coalesce("coverage_limitations", ''))) > 0)),
  ADD CONSTRAINT "inspection_records_justified" CHECK ("coverage" NOT IN ('INACCESSIBLE', 'NOT_APPLICABLE')
    OR length(btrim(coalesce("coverage_justification", ''))) > 0);
ALTER TABLE "criterion_answers"
  ADD CONSTRAINT "criterion_answers_one_criterion" CHECK (("criterion_id" IS NULL) <> ("own_criterion_id" IS NULL)),
  ADD CONSTRAINT "criterion_answers_na_justified" CHECK (NOT "not_applicable" OR length(btrim(coalesce("na_justification", ''))) > 0);

ALTER TABLE "field_occurrences"
  ADD CONSTRAINT "field_occurrences_title" CHECK (length(btrim("title")) > 0),
  ADD CONSTRAINT "field_occurrences_geo" CHECK (("latitude" IS NULL) = ("longitude" IS NULL)
    AND ("latitude" IS NULL OR ("latitude" BETWEEN -90 AND 90 AND "longitude" BETWEEN -180 AND 180)));
ALTER TABLE "field_measurements"
  ADD CONSTRAINT "field_measurements_text" CHECK (length(btrim("quantity")) > 0 AND length(btrim("unit")) > 0
    AND length(btrim("method")) > 0 AND length(btrim("location_detail")) > 0),
  ADD CONSTRAINT "field_measurements_geo" CHECK (("latitude" IS NULL) = ("longitude" IS NULL)
    AND ("latitude" IS NULL OR ("latitude" BETWEEN -90 AND 90 AND "longitude" BETWEEN -180 AND 180)));
ALTER TABLE "field_photos"
  ADD CONSTRAINT "field_photos_geo" CHECK (("latitude" IS NULL) = ("longitude" IS NULL)
    AND ("latitude" IS NULL OR ("latitude" BETWEEN -90 AND 90 AND "longitude" BETWEEN -180 AND 180)));
ALTER TABLE "field_audios"
  ADD CONSTRAINT "field_audios_reviewed" CHECK ("transcript_status" <> 'REVIEWED'
    OR (length(btrim(coalesce("transcript", ''))) > 0 AND "transcript_reviewed_by_id" IS NOT NULL AND "transcript_reviewed_at" IS NOT NULL));
ALTER TABLE "environment_readings"
  ADD CONSTRAINT "environment_readings_ranges" CHECK (("humidity_pct" IS NULL OR "humidity_pct" BETWEEN 0 AND 100)
    AND ("temperature_c" IS NULL OR "temperature_c" BETWEEN -50 AND 70));
ALTER TABLE "access_limitations"
  ADD CONSTRAINT "access_limitations_one_target" CHECK (("building_id" IS NULL) <> ("location_id" IS NULL)),
  ADD CONSTRAINT "access_limitations_justified" CHECK (length(btrim("justification")) > 0);

-- ═════════════ Funções ═════════════

-- Colunas que não mudam depois de criadas (argumentos: nomes das colunas).
CREATE OR REPLACE FUNCTION siigp_cols_immutable() RETURNS trigger AS $$
DECLARE c text;
BEGIN
  FOREACH c IN ARRAY TG_ARGV LOOP
    IF (to_jsonb(NEW) -> c) IS DISTINCT FROM (to_jsonb(OLD) -> c) THEN
      RAISE EXCEPTION 'integrity: o campo % não pode ser alterado', c USING ERRCODE = '23514';
    END IF;
  END LOOP;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION siigp_no_delete() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'integrity: registros de campo não são apagados (use a desativação)' USING ERRCODE = '23514';
END $$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION siigp_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'integrity: o registro de sincronização não pode ser alterado nem apagado' USING ERRCODE = '23514';
END $$ LANGUAGE plpgsql;

-- O critério respondido é do tipo do componente (ou próprio do componente) do registro.
CREATE OR REPLACE FUNCTION siigp_answer_integrity() RETURNS trigger AS $$
DECLARE comp uuid; ctype uuid; rorg uuid; ok boolean;
BEGIN
  SELECT r."component_id", r."organization_id", c."type_id" INTO comp, rorg, ctype
    FROM "inspection_records" r JOIN "components" c ON c."id" = r."component_id" WHERE r."id" = NEW."record_id";
  IF comp IS NULL OR rorg <> NEW."organization_id" THEN
    RAISE EXCEPTION 'integrity: registro de inspeção inexistente ou de outra organização' USING ERRCODE = '23514';
  END IF;
  IF NEW."criterion_id" IS NOT NULL THEN
    SELECT EXISTS (SELECT 1 FROM "inspection_criteria" k WHERE k."id" = NEW."criterion_id" AND k."type_id" = ctype) INTO ok;
  ELSE
    SELECT EXISTS (SELECT 1 FROM "component_criteria" k WHERE k."id" = NEW."own_criterion_id" AND k."component_id" = comp) INTO ok;
  END IF;
  IF NOT ok THEN
    RAISE EXCEPTION 'integrity: o critério não pertence ao componente inspecionado' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

-- Filhos do registro (ocorrência, medida, foto, áudio): registro da mesma organização e
-- ocorrência (quando informada) do mesmo registro.
CREATE OR REPLACE FUNCTION siigp_record_child_integrity() RETURNS trigger AS $$
DECLARE rorg uuid; occ_record uuid; occ uuid;
BEGIN
  SELECT "organization_id" INTO rorg FROM "inspection_records" WHERE "id" = NEW."record_id";
  IF rorg IS DISTINCT FROM NEW."organization_id" THEN
    RAISE EXCEPTION 'integrity: registro de inspeção inexistente ou de outra organização' USING ERRCODE = '23514';
  END IF;
  IF TG_TABLE_NAME <> 'field_occurrences' THEN
    occ := (to_jsonb(NEW) ->> 'occurrence_id')::uuid;
    IF occ IS NOT NULL THEN
      SELECT "record_id" INTO occ_record FROM "field_occurrences" WHERE "id" = occ;
      IF occ_record IS DISTINCT FROM NEW."record_id" THEN
        RAISE EXCEPTION 'integrity: a ocorrência informada não é deste registro de inspeção' USING ERRCODE = '23514';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

-- ═════════════ Gatilhos ═════════════
CREATE TRIGGER "inspection_campaigns_project_same_org" BEFORE INSERT OR UPDATE OF "project_id", "organization_id" ON "inspection_campaigns" FOR EACH ROW EXECUTE FUNCTION siigp_project_same_org();
CREATE TRIGGER "inspection_campaigns_project_immutable" BEFORE UPDATE OF "project_id" ON "inspection_campaigns" FOR EACH ROW EXECUTE FUNCTION siigp_project_immutable();
CREATE TRIGGER "inspection_campaigns_org_immutable" BEFORE UPDATE OF "organization_id" ON "inspection_campaigns" FOR EACH ROW EXECUTE FUNCTION siigp_org_immutable();

CREATE TRIGGER "campaign_members_campaign_same_org" BEFORE INSERT OR UPDATE ON "campaign_members" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('inspection_campaigns', 'campaign_id');
CREATE TRIGGER "campaign_members_user_same_org" BEFORE INSERT OR UPDATE ON "campaign_members" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('users', 'user_id');

CREATE TRIGGER "campaign_scope_areas_campaign_same_org" BEFORE INSERT OR UPDATE ON "campaign_scope_areas" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('inspection_campaigns', 'campaign_id');
CREATE TRIGGER "campaign_scope_areas_building" BEFORE INSERT OR UPDATE ON "campaign_scope_areas" FOR EACH ROW EXECUTE FUNCTION siigp_child_same_project('inspection_campaigns', 'campaign_id', 'buildings', 'building_id');
CREATE TRIGGER "campaign_scope_areas_location" BEFORE INSERT OR UPDATE ON "campaign_scope_areas" FOR EACH ROW EXECUTE FUNCTION siigp_child_same_project('inspection_campaigns', 'campaign_id', 'locations', 'location_id');
CREATE TRIGGER "campaign_scope_systems_campaign_same_org" BEFORE INSERT OR UPDATE ON "campaign_scope_systems" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('inspection_campaigns', 'campaign_id');
CREATE TRIGGER "campaign_scope_systems_kind" BEFORE INSERT OR UPDATE ON "campaign_scope_systems" FOR EACH ROW EXECUTE FUNCTION siigp_opt_catalog_kind('system_id', 'SYSTEM');

CREATE TRIGGER "inspection_records_campaign_same_org" BEFORE INSERT OR UPDATE ON "inspection_records" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('inspection_campaigns', 'campaign_id');
CREATE TRIGGER "inspection_records_component_project" BEFORE INSERT OR UPDATE ON "inspection_records" FOR EACH ROW EXECUTE FUNCTION siigp_child_same_project('inspection_campaigns', 'campaign_id', 'components', 'component_id');
CREATE TRIGGER "inspection_records_immutable" BEFORE UPDATE ON "inspection_records" FOR EACH ROW EXECUTE FUNCTION siigp_cols_immutable('organization_id', 'campaign_id', 'component_id', 'created_by_id', 'created_at');
CREATE TRIGGER "inspection_records_limitation" BEFORE INSERT OR UPDATE ON "inspection_records" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('access_limitations', 'access_limitation_id');

CREATE TRIGGER "criterion_answers_integrity" BEFORE INSERT OR UPDATE ON "criterion_answers" FOR EACH ROW EXECUTE FUNCTION siigp_answer_integrity();
CREATE TRIGGER "criterion_answers_immutable" BEFORE UPDATE ON "criterion_answers" FOR EACH ROW EXECUTE FUNCTION siigp_cols_immutable('organization_id', 'record_id', 'criterion_id', 'own_criterion_id', 'created_by_id', 'created_at');
CREATE TRIGGER "criterion_answers_no_delete" BEFORE DELETE ON "criterion_answers" FOR EACH ROW EXECUTE FUNCTION siigp_no_delete();

CREATE TRIGGER "field_occurrences_integrity" BEFORE INSERT OR UPDATE ON "field_occurrences" FOR EACH ROW EXECUTE FUNCTION siigp_record_child_integrity();
CREATE TRIGGER "field_occurrences_manifestation" BEFORE INSERT OR UPDATE ON "field_occurrences" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('manifestations', 'manifestation_id');
CREATE TRIGGER "field_occurrences_immutable" BEFORE UPDATE ON "field_occurrences" FOR EACH ROW EXECUTE FUNCTION siigp_cols_immutable('organization_id', 'record_id', 'created_by_id', 'created_at');
CREATE TRIGGER "field_occurrences_no_delete" BEFORE DELETE ON "field_occurrences" FOR EACH ROW EXECUTE FUNCTION siigp_no_delete();

CREATE TRIGGER "field_measurements_integrity" BEFORE INSERT OR UPDATE ON "field_measurements" FOR EACH ROW EXECUTE FUNCTION siigp_record_child_integrity();
CREATE TRIGGER "field_measurements_instrument" BEFORE INSERT OR UPDATE ON "field_measurements" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('instruments', 'instrument_id');
CREATE TRIGGER "field_measurements_immutable" BEFORE UPDATE ON "field_measurements" FOR EACH ROW EXECUTE FUNCTION siigp_cols_immutable('organization_id', 'record_id', 'created_by_id', 'created_at');
CREATE TRIGGER "field_measurements_no_delete" BEFORE DELETE ON "field_measurements" FOR EACH ROW EXECUTE FUNCTION siigp_no_delete();

-- RF-038/RF-039: o arquivo original da foto nunca muda; a anotação é outro registro e também não muda.
CREATE TRIGGER "field_photos_integrity" BEFORE INSERT OR UPDATE ON "field_photos" FOR EACH ROW EXECUTE FUNCTION siigp_record_child_integrity();
CREATE TRIGGER "field_photos_original_immutable" BEFORE UPDATE ON "field_photos" FOR EACH ROW EXECUTE FUNCTION siigp_cols_immutable('organization_id', 'record_id', 'file_name', 'mime_type', 'size_bytes', 'sha256', 'storage_key', 'created_by_id', 'created_at');
CREATE TRIGGER "field_photos_no_delete" BEFORE DELETE ON "field_photos" FOR EACH ROW EXECUTE FUNCTION siigp_no_delete();
CREATE TRIGGER "photo_annotations_photo_same_org" BEFORE INSERT OR UPDATE ON "photo_annotations" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('field_photos', 'photo_id');
CREATE TRIGGER "photo_annotations_immutable" BEFORE UPDATE ON "photo_annotations" FOR EACH ROW EXECUTE FUNCTION siigp_cols_immutable('organization_id', 'photo_id', 'shapes', 'mime_type', 'size_bytes', 'sha256', 'storage_key', 'created_by_id', 'created_at');
CREATE TRIGGER "photo_annotations_no_delete" BEFORE DELETE ON "photo_annotations" FOR EACH ROW EXECUTE FUNCTION siigp_no_delete();

CREATE TRIGGER "field_audios_integrity" BEFORE INSERT OR UPDATE ON "field_audios" FOR EACH ROW EXECUTE FUNCTION siigp_record_child_integrity();
CREATE TRIGGER "field_audios_file_immutable" BEFORE UPDATE ON "field_audios" FOR EACH ROW EXECUTE FUNCTION siigp_cols_immutable('organization_id', 'record_id', 'file_name', 'mime_type', 'size_bytes', 'sha256', 'storage_key', 'created_by_id', 'created_at');
CREATE TRIGGER "field_audios_no_delete" BEFORE DELETE ON "field_audios" FOR EACH ROW EXECUTE FUNCTION siigp_no_delete();

CREATE TRIGGER "environment_readings_campaign_same_org" BEFORE INSERT OR UPDATE ON "environment_readings" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('inspection_campaigns', 'campaign_id');
CREATE TRIGGER "environment_readings_immutable" BEFORE UPDATE ON "environment_readings" FOR EACH ROW EXECUTE FUNCTION siigp_cols_immutable('organization_id', 'campaign_id', 'created_by_id', 'created_at');

CREATE TRIGGER "access_limitations_campaign_same_org" BEFORE INSERT OR UPDATE ON "access_limitations" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('inspection_campaigns', 'campaign_id');
CREATE TRIGGER "access_limitations_building" BEFORE INSERT OR UPDATE ON "access_limitations" FOR EACH ROW EXECUTE FUNCTION siigp_child_same_project('inspection_campaigns', 'campaign_id', 'buildings', 'building_id');
CREATE TRIGGER "access_limitations_location" BEFORE INSERT OR UPDATE ON "access_limitations" FOR EACH ROW EXECUTE FUNCTION siigp_child_same_project('inspection_campaigns', 'campaign_id', 'locations', 'location_id');
CREATE TRIGGER "access_limitations_immutable" BEFORE UPDATE ON "access_limitations" FOR EACH ROW EXECUTE FUNCTION siigp_cols_immutable('organization_id', 'campaign_id', 'building_id', 'location_id', 'created_by_id', 'created_at');

CREATE TRIGGER "instruments_org_immutable" BEFORE UPDATE OF "organization_id" ON "instruments" FOR EACH ROW EXECUTE FUNCTION siigp_org_immutable();

CREATE TRIGGER "sync_operations_campaign_same_org" BEFORE INSERT ON "sync_operations" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('inspection_campaigns', 'campaign_id');
CREATE TRIGGER "sync_operations_append_only" BEFORE UPDATE OR DELETE ON "sync_operations" FOR EACH ROW EXECUTE FUNCTION siigp_append_only();
CREATE TRIGGER "sync_conflicts_campaign_same_org" BEFORE INSERT OR UPDATE ON "sync_conflicts" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('inspection_campaigns', 'campaign_id');
CREATE TRIGGER "sync_conflicts_immutable" BEFORE UPDATE ON "sync_conflicts" FOR EACH ROW EXECUTE FUNCTION siigp_cols_immutable('organization_id', 'campaign_id', 'op_id', 'entity_type', 'entity_id', 'fields', 'submitted_by_id', 'created_at');
