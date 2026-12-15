-- MOD-08 — regras do laudo garantidas no banco.

ALTER TABLE "report_templates" ADD CONSTRAINT "report_templates_created_by_fk" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "reports" ADD CONSTRAINT "reports_created_by_fk" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "report_revisions" ADD CONSTRAINT "report_revisions_created_by_fk" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "report_revisions" ADD CONSTRAINT "report_revisions_updated_by_fk" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "report_revisions" ADD CONSTRAINT "report_revisions_issued_by_fk" FOREIGN KEY ("issued_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "report_revisions" ADD CONSTRAINT "report_revisions_lead_fk" FOREIGN KEY ("technical_lead_id") REFERENCES "users"("id") ON DELETE RESTRICT;

CREATE TRIGGER "reports_public_code" BEFORE INSERT OR UPDATE ON "reports" FOR EACH ROW EXECUTE FUNCTION siigp_public_code('LAU-');
ALTER TABLE "reports" ADD CONSTRAINT "reports_public_code_format" CHECK ("public_code" ~ '^LAU-[0-9]{6,}$');
ALTER TABLE "reports" ADD CONSTRAINT "reports_title_ck" CHECK (length(btrim("title")) > 0);
CREATE TRIGGER "reports_project" BEFORE INSERT ON "reports" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('projects', 'project_id');
CREATE TRIGGER "reports_campaign" BEFORE INSERT ON "reports" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_project('inspection_campaigns', 'campaign_id');
CREATE TRIGGER "reports_immutable" BEFORE UPDATE ON "reports" FOR EACH ROW EXECUTE FUNCTION siigp_cols_immutable('organization_id', 'project_id', 'campaign_id', 'created_by_id', 'created_at');

-- Modelos: cada versão é imutável (só a situação muda).
ALTER TABLE "report_templates" ADD CONSTRAINT "report_templates_version_ck" CHECK ("version" >= 1);
ALTER TABLE "report_templates" ADD CONSTRAINT "report_templates_sections_ck" CHECK (jsonb_typeof("sections") = 'array');
CREATE TRIGGER "report_templates_immutable" BEFORE UPDATE ON "report_templates" FOR EACH ROW
  EXECUTE FUNCTION siigp_cols_immutable('organization_id', 'code', 'name', 'version', 'sections', 'change_note', 'builtin', 'created_by_id', 'created_at');

-- Revisões
ALTER TABLE "report_revisions" ADD CONSTRAINT "report_revisions_revision_ck" CHECK ("revision" >= 0);
ALTER TABLE "report_revisions" ADD CONSTRAINT "report_revisions_kind_ck" CHECK ("responsibility_kind" IS NULL OR "responsibility_kind" IN ('ART', 'RRT', 'TRT'));
-- Emitida: conteúdo congelado, hash, data, emissor, conclusão, responsável técnico e ART/RRT.
ALTER TABLE "report_revisions" ADD CONSTRAINT "report_revisions_issued_ck" CHECK ("state" = 'DRAFT' OR (
  "content" IS NOT NULL AND "content_sha256" IS NOT NULL AND "issued_at" IS NOT NULL AND "issued_by_id" IS NOT NULL
  AND length(btrim(coalesce("conclusion", ''))) > 0 AND "technical_lead_id" IS NOT NULL
  AND "responsibility_kind" IS NOT NULL AND length(btrim(coalesce("responsibility_number", ''))) > 0));
ALTER TABLE "report_revisions" ADD CONSTRAINT "report_revisions_draft_ck" CHECK ("state" <> 'DRAFT' OR ("content" IS NULL AND "issued_at" IS NULL));
ALTER TABLE "report_revisions" ADD CONSTRAINT "report_revisions_superseded_ck" CHECK (("state" = 'SUPERSEDED') = ("superseded_at" IS NOT NULL));
CREATE UNIQUE INDEX "report_revisions_one_draft" ON "report_revisions" ("report_id") WHERE "state" = 'DRAFT';
CREATE UNIQUE INDEX "report_revisions_one_issued" ON "report_revisions" ("report_id") WHERE "state" = 'ISSUED';
CREATE TRIGGER "report_revisions_report" BEFORE INSERT ON "report_revisions" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('reports', 'report_id');
CREATE TRIGGER "report_revisions_template" BEFORE INSERT OR UPDATE ON "report_revisions" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('report_templates', 'template_id');

-- RF-102: a versão emitida nunca muda; só pode passar a "substituída", sem tocar no conteúdo.
CREATE OR REPLACE FUNCTION siigp_report_revision_lock() RETURNS trigger AS $$
DECLARE ok boolean;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'integrity: revisões de laudo não são apagadas' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW."state" <> 'DRAFT' THEN RAISE EXCEPTION 'integrity: a revisão nasce em elaboração' USING ERRCODE = '23514'; END IF;
    RETURN NEW;
  END IF;
  IF NEW."id" <> OLD."id" OR NEW."report_id" <> OLD."report_id" OR NEW."revision" <> OLD."revision" OR NEW."organization_id" <> OLD."organization_id" THEN
    RAISE EXCEPTION 'integrity: identificação da revisão não pode ser alterada' USING ERRCODE = '23514';
  END IF;
  IF OLD."state" = 'SUPERSEDED' THEN
    RAISE EXCEPTION 'integrity: revisão emitida não pode ser alterada' USING ERRCODE = '23514';
  END IF;
  IF OLD."state" = 'ISSUED' THEN
    IF NEW."state" <> 'SUPERSEDED' OR (to_jsonb(NEW) - 'state' - 'superseded_at' - 'updated_at' - 'updated_by_id') IS DISTINCT FROM (to_jsonb(OLD) - 'state' - 'superseded_at' - 'updated_at' - 'updated_by_id') THEN
      RAISE EXCEPTION 'integrity: revisão emitida não pode ser alterada' USING ERRCODE = '23514';
    END IF;
  END IF;
  IF OLD."state" = 'DRAFT' AND NEW."state" = 'SUPERSEDED' THEN
    RAISE EXCEPTION 'integrity: só uma revisão emitida pode ser substituída' USING ERRCODE = '23514';
  END IF;
  -- Emissão: o responsável técnico é quem emite e precisa ter registro profissional.
  IF OLD."state" = 'DRAFT' AND NEW."state" = 'ISSUED' THEN
    SELECT EXISTS (SELECT 1 FROM "users" u WHERE u."id" = NEW."technical_lead_id" AND u."organization_id" = NEW."organization_id" AND u."status" = 'ACTIVE'
      AND length(btrim(coalesce(u."professional_registry", ''))) > 0) INTO ok;
    IF NOT ok OR NEW."issued_by_id" <> NEW."technical_lead_id" THEN
      RAISE EXCEPTION 'integrity: o laudo é emitido pelo responsável técnico, com registro profissional' USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER "report_revisions_lock" BEFORE INSERT OR UPDATE OR DELETE ON "report_revisions" FOR EACH ROW EXECUTE FUNCTION siigp_report_revision_lock();

CREATE TRIGGER "reports_no_delete" BEFORE DELETE ON "reports" FOR EACH ROW EXECUTE FUNCTION siigp_no_delete();
CREATE TRIGGER "report_templates_no_delete" BEFORE DELETE ON "report_templates" FOR EACH ROW EXECUTE FUNCTION siigp_no_delete();
