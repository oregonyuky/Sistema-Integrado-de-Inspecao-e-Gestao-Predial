-- MOD-03: regras de integridade (CHECKs e triggers). Mensagens "integrity:" viram 409 na API.

-- ═════════════ CHECK constraints ═════════════
ALTER TABLE "document_types"
  ADD CONSTRAINT "document_types_code_format" CHECK ("code" ~ '^[A-Z0-9][A-Z0-9._/-]*$'),
  ADD CONSTRAINT "document_types_name_not_blank" CHECK (length(btrim("name")) > 0);
ALTER TABLE "document_requirements"
  ADD CONSTRAINT "document_requirements_title_not_blank" CHECK (length(btrim("title")) > 0),
  ADD CONSTRAINT "document_requirements_requested_date" CHECK ("request_status" <> 'REQUESTED' OR "requested_at" IS NOT NULL),
  ADD CONSTRAINT "document_requirements_received_date" CHECK ("request_status" <> 'RECEIVED' OR "received_at" IS NOT NULL),
  ADD CONSTRAINT "document_requirements_unavailable_reason" CHECK ("request_status" <> 'UNAVAILABLE' OR length(btrim(coalesce("unavailable_reason", ''))) > 0);
ALTER TABLE "documents"
  ADD CONSTRAINT "documents_title_not_blank" CHECK (length(btrim("title")) > 0),
  ADD CONSTRAINT "documents_dates_order" CHECK ("issue_date" IS NULL OR "expiry_date" IS NULL OR "expiry_date" >= "issue_date");
ALTER TABLE "document_versions"
  ADD CONSTRAINT "document_versions_number_positive" CHECK ("version_number" >= 1),
  ADD CONSTRAINT "document_versions_size_positive" CHECK ("size_bytes" > 0);
ALTER TABLE "document_links"
  ADD CONSTRAINT "document_links_one_target" CHECK (("system_id" IS NULL) <> ("component_id" IS NULL));
ALTER TABLE "document_analyses"
  ADD CONSTRAINT "document_analyses_summary_not_blank" CHECK (length(btrim("summary")) > 0),
  ADD CONSTRAINT "document_analyses_void_reason" CHECK ("status" = 'ACTIVE' OR length(btrim(coalesce("void_reason", ''))) > 0);
ALTER TABLE "anamnesis_entries"
  ADD CONSTRAINT "anamnesis_title_not_blank" CHECK (length(btrim("title")) > 0),
  ADD CONSTRAINT "anamnesis_description_not_blank" CHECK (length(btrim("description")) > 0);
ALTER TABLE "technical_evaluations"
  ADD CONSTRAINT "evaluations_title_not_blank" CHECK (length(btrim("title")) > 0),
  ADD CONSTRAINT "evaluations_final_complete" CHECK (
    "evaluation_status" = 'DRAFT' OR (
      "rating" IS NOT NULL AND length(btrim(coalesce("basis", ''))) > 0 AND length(btrim(coalesce("conclusion", ''))) > 0
      AND "finalized_at" IS NOT NULL));
ALTER TABLE "evaluation_recommendations" ADD CONSTRAINT "evaluation_recommendations_text_not_blank" CHECK (length(btrim("text")) > 0);

-- ═════════════ Funções ═════════════

-- Referência opcional a item do catálogo de um nível (argumentos: coluna, nível).
CREATE OR REPLACE FUNCTION siigp_opt_catalog_kind() RETURNS trigger AS $$
DECLARE ref_id uuid; k catalog_item_kind; o uuid;
BEGIN
  ref_id := (to_jsonb(NEW) ->> TG_ARGV[0])::uuid;
  IF ref_id IS NULL THEN RETURN NEW; END IF;
  SELECT "kind", "organization_id" INTO k, o FROM "catalog_items" WHERE "id" = ref_id;
  IF k IS NULL OR o <> NEW."organization_id" THEN
    RAISE EXCEPTION 'integrity: item do catálogo inexistente ou de outra organização' USING ERRCODE = '23514';
  END IF;
  IF k::text <> TG_ARGV[1] THEN
    RAISE EXCEPTION 'integrity: o item do catálogo informado não é do nível esperado (%)', TG_ARGV[1] USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

-- Registro referenciado (tabela, coluna) deve ser do mesmo empreendimento da linha (que tem project_id).
CREATE OR REPLACE FUNCTION siigp_ref_same_project() RETURNS trigger AS $$
DECLARE ref_id uuid; ref_proj uuid;
BEGIN
  ref_id := (to_jsonb(NEW) ->> TG_ARGV[1])::uuid;
  IF ref_id IS NULL THEN RETURN NEW; END IF;
  EXECUTE format('SELECT "project_id" FROM %I WHERE "id" = $1 AND "organization_id" = $2', TG_ARGV[0]) INTO ref_proj USING ref_id, NEW."organization_id";
  IF ref_proj IS DISTINCT FROM NEW."project_id" THEN
    RAISE EXCEPTION 'integrity: o registro referenciado deve ser do mesmo empreendimento' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

-- Tabelas-filhas sem project_id: o registro referenciado (tabela2.coluna2) deve ser do mesmo empreendimento
-- que o pai (tabela1.coluna1). Argumentos: tabela pai, coluna pai, tabela alvo, coluna alvo.
CREATE OR REPLACE FUNCTION siigp_child_same_project() RETURNS trigger AS $$
DECLARE p1 uuid; p2 uuid; id1 uuid; id2 uuid;
BEGIN
  id1 := (to_jsonb(NEW) ->> TG_ARGV[1])::uuid;
  id2 := (to_jsonb(NEW) ->> TG_ARGV[3])::uuid;
  IF id2 IS NULL THEN RETURN NEW; END IF;
  EXECUTE format('SELECT "project_id" FROM %I WHERE "id" = $1 AND "organization_id" = $2', TG_ARGV[0]) INTO p1 USING id1, NEW."organization_id";
  EXECUTE format('SELECT "project_id" FROM %I WHERE "id" = $1 AND "organization_id" = $2', TG_ARGV[2]) INTO p2 USING id2, NEW."organization_id";
  IF p1 IS NULL OR p2 IS NULL OR p1 <> p2 THEN
    RAISE EXCEPTION 'integrity: os registros vinculados devem ser do mesmo empreendimento' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

-- Versões de documento são imutáveis (RF-030).
CREATE OR REPLACE FUNCTION siigp_document_version_immutable() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'integrity: versões de documento não podem ser alteradas nem apagadas' USING ERRCODE = '23514';
END $$ LANGUAGE plpgsql;

-- Análise: a versão analisada deve ser do mesmo documento; documento e versão não mudam depois.
CREATE OR REPLACE FUNCTION siigp_analysis_integrity() RETURNS trigger AS $$
DECLARE vdoc uuid;
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW."document_id" <> OLD."document_id" OR NEW."version_id" IS DISTINCT FROM OLD."version_id") THEN
    RAISE EXCEPTION 'integrity: o documento e a versão de uma análise não podem ser alterados' USING ERRCODE = '23514';
  END IF;
  IF NEW."version_id" IS NOT NULL THEN
    SELECT "document_id" INTO vdoc FROM "document_versions" WHERE "id" = NEW."version_id";
    IF vdoc IS DISTINCT FROM NEW."document_id" THEN
      RAISE EXCEPTION 'integrity: a versão analisada deve ser do mesmo documento' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

-- Avaliação finalizada não muda de conteúdo (só a situação do registro pode mudar).
CREATE OR REPLACE FUNCTION siigp_evaluation_final_lock() RETURNS trigger AS $$
BEGIN
  IF OLD."evaluation_status" = 'FINAL' AND (
      NEW."evaluation_status" <> OLD."evaluation_status" OR NEW."kind" <> OLD."kind" OR NEW."title" <> OLD."title"
      OR NEW."campaign_ref" IS DISTINCT FROM OLD."campaign_ref" OR NEW."evaluated_on" <> OLD."evaluated_on"
      OR NEW."rating" IS DISTINCT FROM OLD."rating" OR NEW."basis" IS DISTINCT FROM OLD."basis"
      OR NEW."occupation" IS DISTINCT FROM OLD."occupation" OR NEW."unavailable_info" IS DISTINCT FROM OLD."unavailable_info"
      OR NEW."limitations" IS DISTINCT FROM OLD."limitations" OR NEW."conclusion" IS DISTINCT FROM OLD."conclusion"
      OR NEW."finalized_at" IS DISTINCT FROM OLD."finalized_at") THEN
    RAISE EXCEPTION 'integrity: avaliação finalizada não pode ser alterada' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

-- Itens ligados a uma avaliação finalizada não podem ser incluídos, alterados nem removidos.
CREATE OR REPLACE FUNCTION siigp_evaluation_child_lock() RETURNS trigger AS $$
DECLARE st evaluation_status; eid uuid;
BEGIN
  eid := CASE WHEN TG_OP = 'DELETE' THEN OLD."evaluation_id" ELSE NEW."evaluation_id" END;
  SELECT "evaluation_status" INTO st FROM "technical_evaluations" WHERE "id" = eid;
  IF st = 'FINAL' THEN
    RAISE EXCEPTION 'integrity: avaliação finalizada não pode ser alterada' USING ERRCODE = '23514';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$ LANGUAGE plpgsql;

-- ═════════════ Triggers ═════════════
CREATE TRIGGER "document_requirements_project_same_org" BEFORE INSERT OR UPDATE OF "project_id", "organization_id" ON "document_requirements" FOR EACH ROW EXECUTE FUNCTION siigp_project_same_org();
CREATE TRIGGER "document_requirements_project_immutable" BEFORE UPDATE OF "project_id" ON "document_requirements" FOR EACH ROW EXECUTE FUNCTION siigp_project_immutable();
CREATE TRIGGER "document_requirements_type_same_org" BEFORE INSERT OR UPDATE ON "document_requirements" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('document_types', 'document_type_id');

CREATE TRIGGER "documents_project_same_org" BEFORE INSERT OR UPDATE OF "project_id", "organization_id" ON "documents" FOR EACH ROW EXECUTE FUNCTION siigp_project_same_org();
CREATE TRIGGER "documents_project_immutable" BEFORE UPDATE OF "project_id" ON "documents" FOR EACH ROW EXECUTE FUNCTION siigp_project_immutable();
CREATE TRIGGER "documents_type_same_org" BEFORE INSERT OR UPDATE ON "documents" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('document_types', 'document_type_id');
CREATE TRIGGER "documents_requirement_same_project" BEFORE INSERT OR UPDATE ON "documents" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_project('document_requirements', 'requirement_id');

CREATE TRIGGER "document_versions_same_org" BEFORE INSERT ON "document_versions" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('documents', 'document_id');
CREATE TRIGGER "document_versions_immutable" BEFORE UPDATE OR DELETE ON "document_versions" FOR EACH ROW EXECUTE FUNCTION siigp_document_version_immutable();

CREATE TRIGGER "document_links_system_kind" BEFORE INSERT OR UPDATE ON "document_links" FOR EACH ROW EXECUTE FUNCTION siigp_opt_catalog_kind('system_id', 'SYSTEM');
CREATE TRIGGER "document_links_same_org" BEFORE INSERT OR UPDATE ON "document_links" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('documents', 'document_id');
CREATE TRIGGER "document_links_component_project" BEFORE INSERT OR UPDATE ON "document_links" FOR EACH ROW EXECUTE FUNCTION siigp_child_same_project('documents', 'document_id', 'components', 'component_id');

CREATE TRIGGER "document_analyses_same_org" BEFORE INSERT OR UPDATE ON "document_analyses" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('documents', 'document_id');
CREATE TRIGGER "document_analyses_integrity" BEFORE INSERT OR UPDATE ON "document_analyses" FOR EACH ROW EXECUTE FUNCTION siigp_analysis_integrity();

CREATE TRIGGER "anamnesis_project_same_org" BEFORE INSERT OR UPDATE OF "project_id", "organization_id" ON "anamnesis_entries" FOR EACH ROW EXECUTE FUNCTION siigp_project_same_org();
CREATE TRIGGER "anamnesis_project_immutable" BEFORE UPDATE OF "project_id" ON "anamnesis_entries" FOR EACH ROW EXECUTE FUNCTION siigp_project_immutable();
CREATE TRIGGER "anamnesis_responsible_same_org" BEFORE INSERT OR UPDATE ON "anamnesis_entries" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('project_responsibles', 'responsible_id');
CREATE TRIGGER "anamnesis_system_kind" BEFORE INSERT OR UPDATE ON "anamnesis_entries" FOR EACH ROW EXECUTE FUNCTION siigp_opt_catalog_kind('system_id', 'SYSTEM');
CREATE TRIGGER "anamnesis_component_project" BEFORE INSERT OR UPDATE ON "anamnesis_entries" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_project('components', 'component_id');

CREATE TRIGGER "evaluations_project_same_org" BEFORE INSERT OR UPDATE OF "project_id", "organization_id" ON "technical_evaluations" FOR EACH ROW EXECUTE FUNCTION siigp_project_same_org();
CREATE TRIGGER "evaluations_project_immutable" BEFORE UPDATE OF "project_id" ON "technical_evaluations" FOR EACH ROW EXECUTE FUNCTION siigp_project_immutable();
CREATE TRIGGER "evaluations_final_lock" BEFORE UPDATE ON "technical_evaluations" FOR EACH ROW EXECUTE FUNCTION siigp_evaluation_final_lock();
CREATE TRIGGER "evaluation_recommendations_lock" BEFORE INSERT OR UPDATE OR DELETE ON "evaluation_recommendations" FOR EACH ROW EXECUTE FUNCTION siigp_evaluation_child_lock();
CREATE TRIGGER "evaluation_documents_lock" BEFORE INSERT OR UPDATE OR DELETE ON "evaluation_documents" FOR EACH ROW EXECUTE FUNCTION siigp_evaluation_child_lock();
CREATE TRIGGER "evaluation_anamnesis_lock" BEFORE INSERT OR UPDATE OR DELETE ON "evaluation_anamnesis" FOR EACH ROW EXECUTE FUNCTION siigp_evaluation_child_lock();
CREATE TRIGGER "evaluation_documents_same_project" BEFORE INSERT OR UPDATE ON "evaluation_documents" FOR EACH ROW EXECUTE FUNCTION siigp_child_same_project('technical_evaluations', 'evaluation_id', 'documents', 'document_id');
CREATE TRIGGER "evaluation_anamnesis_same_project" BEFORE INSERT OR UPDATE ON "evaluation_anamnesis" FOR EACH ROW EXECUTE FUNCTION siigp_child_same_project('technical_evaluations', 'evaluation_id', 'anamnesis_entries', 'entry_id');
CREATE TRIGGER "evaluation_recommendations_same_org" BEFORE INSERT OR UPDATE ON "evaluation_recommendations" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('technical_evaluations', 'evaluation_id');

CREATE TRIGGER "document_types_org_immutable" BEFORE UPDATE OF "organization_id" ON "document_types" FOR EACH ROW EXECUTE FUNCTION siigp_org_immutable();
CREATE TRIGGER "document_requirements_org_immutable" BEFORE UPDATE OF "organization_id" ON "document_requirements" FOR EACH ROW EXECUTE FUNCTION siigp_org_immutable();
CREATE TRIGGER "documents_org_immutable" BEFORE UPDATE OF "organization_id" ON "documents" FOR EACH ROW EXECUTE FUNCTION siigp_org_immutable();
CREATE TRIGGER "document_links_org_immutable" BEFORE UPDATE OF "organization_id" ON "document_links" FOR EACH ROW EXECUTE FUNCTION siigp_org_immutable();
CREATE TRIGGER "document_analyses_org_immutable" BEFORE UPDATE OF "organization_id" ON "document_analyses" FOR EACH ROW EXECUTE FUNCTION siigp_org_immutable();
CREATE TRIGGER "anamnesis_org_immutable" BEFORE UPDATE OF "organization_id" ON "anamnesis_entries" FOR EACH ROW EXECUTE FUNCTION siigp_org_immutable();
CREATE TRIGGER "evaluations_org_immutable" BEFORE UPDATE OF "organization_id" ON "technical_evaluations" FOR EACH ROW EXECUTE FUNCTION siigp_org_immutable();
