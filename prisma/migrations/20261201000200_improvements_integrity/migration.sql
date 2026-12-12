-- Melhorias (dez/2026): regras de integridade (CHECKs e triggers).
-- Mensagens começam com "integrity:" para serem traduzidas pela API (ERRCODE 23514).

-- ═════════════════════ CHECK constraints ═════════════════════
ALTER TABLE "option_items"
  ADD CONSTRAINT "option_items_code_format" CHECK ("code" ~ '^[A-Z0-9][A-Z0-9._/-]*$'),
  ADD CONSTRAINT "option_items_name_not_blank" CHECK (length(btrim("name")) > 0);
ALTER TABLE "interventions"
  ADD CONSTRAINT "interventions_name_not_blank" CHECK (length(btrim("name")) > 0),
  ADD CONSTRAINT "interventions_dates_order" CHECK ("start_date" IS NULL OR "end_date" IS NULL OR "end_date" >= "start_date");
ALTER TABLE "intervention_areas" ADD CONSTRAINT "intervention_areas_area_positive" CHECK ("area_m2" IS NULL OR "area_m2" >= 0);
ALTER TABLE "integrated_systems" ADD CONSTRAINT "integrated_systems_name_not_blank" CHECK (length(btrim("name")) > 0);
ALTER TABLE "catalog_type_fields"
  ADD CONSTRAINT "type_fields_code_format" CHECK ("code" ~ '^[A-Z0-9][A-Z0-9._/-]*$'),
  ADD CONSTRAINT "type_fields_label_not_blank" CHECK (length(btrim("label")) > 0),
  ADD CONSTRAINT "type_fields_options_select" CHECK (
    ("kind" = 'SELECT' AND cardinality("options") >= 2) OR ("kind" <> 'SELECT' AND cardinality("options") = 0));
ALTER TABLE "component_criteria"
  ADD CONSTRAINT "component_criteria_code_format" CHECK ("code" ~ '^[A-Z0-9][A-Z0-9._/-]*$'),
  ADD CONSTRAINT "component_criteria_label_not_blank" CHECK (length(btrim("label")) > 0),
  ADD CONSTRAINT "component_criteria_range_valid" CHECK ("min_value" IS NULL OR "max_value" IS NULL OR "min_value" <= "max_value"),
  ADD CONSTRAINT "component_criteria_range_only_number" CHECK ("response_type" = 'NUMBER' OR ("min_value" IS NULL AND "max_value" IS NULL)),
  ADD CONSTRAINT "component_criteria_options_choice" CHECK (
    ("response_type" = 'SINGLE_CHOICE' AND cardinality("options") >= 2) OR
    ("response_type" <> 'SINGLE_CHOICE' AND cardinality("options") = 0));
ALTER TABLE "component_photos" ADD CONSTRAINT "component_photos_image_only" CHECK ("mime_type" IN ('image/png', 'image/jpeg', 'image/webp'));

-- ═════════════════════ Funções ═════════════════════

-- Item de lista padrão do sistema não pode ser alterado nem desativado; a lista de um item nunca muda.
CREATE OR REPLACE FUNCTION siigp_option_item_integrity() RETURNS trigger AS $$
BEGIN
  IF NEW."list" <> OLD."list" THEN
    RAISE EXCEPTION 'integrity: a lista de um item não pode ser alterada' USING ERRCODE = '23514';
  END IF;
  IF OLD."builtin" AND (NEW."builtin" IS DISTINCT FROM OLD."builtin" OR NEW."code" <> OLD."code" OR NEW."name" <> OLD."name" OR NEW."status" <> OLD."status") THEN
    RAISE EXCEPTION 'integrity: itens padrão do sistema não podem ser alterados nem desativados' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

-- Referência a item de lista de uma lista específica (argumentos: coluna e lista).
CREATE OR REPLACE FUNCTION siigp_ref_option() RETURNS trigger AS $$
DECLARE ref_id uuid; l option_list; o uuid;
BEGIN
  ref_id := (to_jsonb(NEW) ->> TG_ARGV[0])::uuid;
  IF ref_id IS NULL THEN RETURN NEW; END IF;
  SELECT "list", "organization_id" INTO l, o FROM "option_items" WHERE "id" = ref_id;
  IF l IS NULL OR o <> NEW."organization_id" THEN
    RAISE EXCEPTION 'integrity: item de lista inexistente ou de outra organização' USING ERRCODE = '23514';
  END IF;
  IF l::text <> TG_ARGV[1] THEN
    RAISE EXCEPTION 'integrity: o item informado não pertence à lista esperada (%)', TG_ARGV[1] USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

-- A localização referenciada (coluna location_id) deve ser do mesmo empreendimento.
CREATE OR REPLACE FUNCTION siigp_ref_location_same_project() RETURNS trigger AS $$
DECLARE lproj uuid;
BEGIN
  IF NEW."location_id" IS NULL THEN RETURN NEW; END IF;
  SELECT "project_id" INTO lproj FROM "locations" WHERE "id" = NEW."location_id" AND "organization_id" = NEW."organization_id";
  IF lproj IS NULL OR lproj <> NEW."project_id" THEN
    RAISE EXCEPTION 'integrity: a localização deve pertencer ao mesmo empreendimento' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

-- Componente vinculado a uma intervenção deve ser do mesmo empreendimento.
CREATE OR REPLACE FUNCTION siigp_intervention_component_integrity() RETURNS trigger AS $$
DECLARE iproj uuid; cproj uuid;
BEGIN
  SELECT "project_id" INTO iproj FROM "interventions" WHERE "id" = NEW."intervention_id" AND "organization_id" = NEW."organization_id";
  SELECT "project_id" INTO cproj FROM "components" WHERE "id" = NEW."component_id" AND "organization_id" = NEW."organization_id";
  IF iproj IS NULL OR cproj IS NULL OR iproj <> cproj THEN
    RAISE EXCEPTION 'integrity: o componente deve pertencer ao mesmo empreendimento da intervenção' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

-- Sistema no pavimento: local e sistema imutáveis; sistema integrado do mesmo empreendimento e mesmo sistema.
CREATE OR REPLACE FUNCTION siigp_location_system_integrity() RETURNS trigger AS $$
DECLARE iproj uuid; isys uuid;
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW."location_id" <> OLD."location_id" OR NEW."system_id" <> OLD."system_id") THEN
    RAISE EXCEPTION 'integrity: o local e o sistema de um sistema do pavimento não podem ser alterados' USING ERRCODE = '23514';
  END IF;
  IF NEW."integrated_system_id" IS NOT NULL THEN
    SELECT "project_id", "system_id" INTO iproj, isys FROM "integrated_systems"
      WHERE "id" = NEW."integrated_system_id" AND "organization_id" = NEW."organization_id";
    IF iproj IS NULL OR iproj <> NEW."project_id" THEN
      RAISE EXCEPTION 'integrity: o sistema integrado deve pertencer ao mesmo empreendimento' USING ERRCODE = '23514';
    END IF;
    IF isys <> NEW."system_id" THEN
      RAISE EXCEPTION 'integrity: o sistema integrado deve reunir o mesmo sistema do catálogo' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

-- Componente em um sistema do pavimento: mesmo empreendimento, mesmo local e tipo pertencente ao sistema.
CREATE OR REPLACE FUNCTION siigp_component_location_system() RETURNS trigger AS $$
DECLARE ls_proj uuid; ls_loc uuid; ls_sys uuid; p uuid; root uuid; guard int := 0;
BEGIN
  IF NEW."location_system_id" IS NULL THEN RETURN NEW; END IF;
  SELECT "project_id", "location_id", "system_id" INTO ls_proj, ls_loc, ls_sys FROM "location_systems"
    WHERE "id" = NEW."location_system_id" AND "organization_id" = NEW."organization_id";
  IF ls_proj IS NULL OR ls_proj <> NEW."project_id" THEN
    RAISE EXCEPTION 'integrity: o sistema do pavimento deve pertencer ao mesmo empreendimento do componente' USING ERRCODE = '23514';
  END IF;
  IF NEW."location_id" IS DISTINCT FROM ls_loc THEN
    RAISE EXCEPTION 'integrity: o local do componente deve ser o mesmo do sistema do pavimento' USING ERRCODE = '23514';
  END IF;
  -- sobe do tipo até o sistema raiz do catálogo
  root := NEW."type_id";
  LOOP
    SELECT "parent_id" INTO p FROM "catalog_items" WHERE "id" = root;
    EXIT WHEN p IS NULL;
    root := p; guard := guard + 1;
    EXIT WHEN guard > 10;
  END LOOP;
  IF root <> ls_sys THEN
    RAISE EXCEPTION 'integrity: o tipo do componente não pertence ao sistema escolhido' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

-- Critério dispensado deve ser do tipo do próprio componente.
CREATE OR REPLACE FUNCTION siigp_criterion_exclusion_integrity() RETURNS trigger AS $$
DECLARE ctype uuid; ktype uuid;
BEGIN
  SELECT "type_id" INTO ctype FROM "components" WHERE "id" = NEW."component_id" AND "organization_id" = NEW."organization_id";
  SELECT "type_id" INTO ktype FROM "inspection_criteria" WHERE "id" = NEW."criterion_id" AND "organization_id" = NEW."organization_id";
  IF ctype IS NULL OR ktype IS NULL OR ctype <> ktype THEN
    RAISE EXCEPTION 'integrity: o critério dispensado deve ser do tipo do componente' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

-- ═════════════════════ Triggers ═════════════════════
CREATE TRIGGER "option_items_integrity" BEFORE UPDATE ON "option_items"
  FOR EACH ROW EXECUTE FUNCTION siigp_option_item_integrity();
CREATE TRIGGER "locations_custom_type" BEFORE INSERT OR UPDATE OF "custom_type_id", "organization_id" ON "locations"
  FOR EACH ROW EXECUTE FUNCTION siigp_ref_option('custom_type_id', 'LOCATION_TYPE');

CREATE TRIGGER "interventions_project_same_org" BEFORE INSERT OR UPDATE OF "project_id", "organization_id" ON "interventions"
  FOR EACH ROW EXECUTE FUNCTION siigp_project_same_org();
CREATE TRIGGER "interventions_project_immutable" BEFORE UPDATE OF "project_id" ON "interventions"
  FOR EACH ROW EXECUTE FUNCTION siigp_project_immutable();
CREATE TRIGGER "interventions_type" BEFORE INSERT OR UPDATE OF "type_id", "organization_id" ON "interventions"
  FOR EACH ROW EXECUTE FUNCTION siigp_ref_option('type_id', 'INTERVENTION_TYPE');
CREATE TRIGGER "interventions_location" BEFORE INSERT OR UPDATE OF "location_id", "project_id" ON "interventions"
  FOR EACH ROW EXECUTE FUNCTION siigp_ref_location_same_project();
CREATE TRIGGER "intervention_areas_same_org" BEFORE INSERT OR UPDATE ON "intervention_areas"
  FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('interventions', 'intervention_id');
CREATE TRIGGER "intervention_areas_category" BEFORE INSERT OR UPDATE ON "intervention_areas"
  FOR EACH ROW EXECUTE FUNCTION siigp_ref_option('category_id', 'AREA_CATEGORY');
CREATE TRIGGER "intervention_components_integrity" BEFORE INSERT OR UPDATE ON "intervention_components"
  FOR EACH ROW EXECUTE FUNCTION siigp_intervention_component_integrity();

CREATE TRIGGER "integrated_systems_project_same_org" BEFORE INSERT OR UPDATE OF "project_id", "organization_id" ON "integrated_systems"
  FOR EACH ROW EXECUTE FUNCTION siigp_project_same_org();
CREATE TRIGGER "integrated_systems_project_immutable" BEFORE UPDATE OF "project_id" ON "integrated_systems"
  FOR EACH ROW EXECUTE FUNCTION siigp_project_immutable();
CREATE TRIGGER "integrated_systems_system_kind" BEFORE INSERT OR UPDATE OF "system_id", "organization_id" ON "integrated_systems"
  FOR EACH ROW EXECUTE FUNCTION siigp_ref_catalog_kind('system_id', 'SYSTEM');

CREATE TRIGGER "location_systems_project_same_org" BEFORE INSERT OR UPDATE OF "project_id", "organization_id" ON "location_systems"
  FOR EACH ROW EXECUTE FUNCTION siigp_project_same_org();
CREATE TRIGGER "location_systems_project_immutable" BEFORE UPDATE OF "project_id" ON "location_systems"
  FOR EACH ROW EXECUTE FUNCTION siigp_project_immutable();
CREATE TRIGGER "location_systems_system_kind" BEFORE INSERT OR UPDATE OF "system_id", "organization_id" ON "location_systems"
  FOR EACH ROW EXECUTE FUNCTION siigp_ref_catalog_kind('system_id', 'SYSTEM');
CREATE TRIGGER "location_systems_location" BEFORE INSERT OR UPDATE OF "location_id", "project_id" ON "location_systems"
  FOR EACH ROW EXECUTE FUNCTION siigp_ref_location_same_project();
CREATE TRIGGER "location_systems_integrity" BEFORE INSERT OR UPDATE ON "location_systems"
  FOR EACH ROW EXECUTE FUNCTION siigp_location_system_integrity();

CREATE TRIGGER "components_location_system" BEFORE INSERT OR UPDATE OF "location_system_id", "location_id", "type_id" ON "components"
  FOR EACH ROW EXECUTE FUNCTION siigp_component_location_system();

CREATE TRIGGER "type_fields_type_kind" BEFORE INSERT OR UPDATE OF "type_id", "organization_id" ON "catalog_type_fields"
  FOR EACH ROW EXECUTE FUNCTION siigp_ref_catalog_kind('type_id', 'TYPE');
CREATE TRIGGER "component_criteria_same_org" BEFORE INSERT OR UPDATE ON "component_criteria"
  FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('components', 'component_id');
CREATE TRIGGER "component_exclusions_integrity" BEFORE INSERT OR UPDATE ON "component_criterion_exclusions"
  FOR EACH ROW EXECUTE FUNCTION siigp_criterion_exclusion_integrity();
CREATE TRIGGER "component_photos_same_org" BEFORE INSERT OR UPDATE ON "component_photos"
  FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('components', 'component_id');

CREATE TRIGGER "option_items_org_immutable" BEFORE UPDATE OF "organization_id" ON "option_items" FOR EACH ROW EXECUTE FUNCTION siigp_org_immutable();
CREATE TRIGGER "interventions_org_immutable" BEFORE UPDATE OF "organization_id" ON "interventions" FOR EACH ROW EXECUTE FUNCTION siigp_org_immutable();
CREATE TRIGGER "intervention_areas_org_immutable" BEFORE UPDATE OF "organization_id" ON "intervention_areas" FOR EACH ROW EXECUTE FUNCTION siigp_org_immutable();
CREATE TRIGGER "intervention_components_org_immutable" BEFORE UPDATE OF "organization_id" ON "intervention_components" FOR EACH ROW EXECUTE FUNCTION siigp_org_immutable();
CREATE TRIGGER "integrated_systems_org_immutable" BEFORE UPDATE OF "organization_id" ON "integrated_systems" FOR EACH ROW EXECUTE FUNCTION siigp_org_immutable();
CREATE TRIGGER "location_systems_org_immutable" BEFORE UPDATE OF "organization_id" ON "location_systems" FOR EACH ROW EXECUTE FUNCTION siigp_org_immutable();
CREATE TRIGGER "type_fields_org_immutable" BEFORE UPDATE OF "organization_id" ON "catalog_type_fields" FOR EACH ROW EXECUTE FUNCTION siigp_org_immutable();
CREATE TRIGGER "component_criteria_org_immutable" BEFORE UPDATE OF "organization_id" ON "component_criteria" FOR EACH ROW EXECUTE FUNCTION siigp_org_immutable();
CREATE TRIGGER "component_exclusions_org_immutable" BEFORE UPDATE OF "organization_id" ON "component_criterion_exclusions" FOR EACH ROW EXECUTE FUNCTION siigp_org_immutable();
CREATE TRIGGER "component_photos_org_immutable" BEFORE UPDATE OF "organization_id" ON "component_photos" FOR EACH ROW EXECUTE FUNCTION siigp_org_immutable();
