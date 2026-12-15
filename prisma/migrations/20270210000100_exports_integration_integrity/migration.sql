-- MOD-15: relatórios emitidos (versões preservadas) e chaves de API.

ALTER TABLE "generated_reports" ADD CONSTRAINT "generated_reports_campaign_fkey" FOREIGN KEY ("campaign_id") REFERENCES "inspection_campaigns"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "generated_reports" ADD CONSTRAINT "generated_reports_created_by_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "generated_reports" ADD CONSTRAINT "generated_reports_ck" CHECK (
  length(btrim("title")) > 0 AND "version" >= 1 AND "pdf_size" > 0 AND "docx_size" > 0
  AND "pdf_sha256" ~ '^[0-9a-f]{64}$' AND "docx_sha256" ~ '^[0-9a-f]{64}$');

-- RF-168: o número da versão é dado pelo banco (sequencial por empreendimento e tipo de relatório).
CREATE OR REPLACE FUNCTION siigp_generated_report_version() RETURNS trigger AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('generated_reports:' || NEW."project_id"::text || ':' || NEW."kind"::text));
  SELECT coalesce(max("version"), 0) + 1 INTO NEW."version" FROM "generated_reports" WHERE "project_id" = NEW."project_id" AND "kind" = NEW."kind";
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER "generated_reports_version" BEFORE INSERT ON "generated_reports" FOR EACH ROW EXECUTE FUNCTION siigp_generated_report_version();

-- RF-168: versão emitida é preservada: não muda nem é apagada.
CREATE OR REPLACE FUNCTION siigp_generated_report_frozen() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'integrity: relatório emitido é preservado e não pode ser alterado nem apagado (emita uma nova versão)' USING ERRCODE = '23514';
END $$ LANGUAGE plpgsql;
CREATE TRIGGER "generated_reports_frozen" BEFORE UPDATE OR DELETE ON "generated_reports" FOR EACH ROW EXECUTE FUNCTION siigp_generated_report_frozen();
CREATE TRIGGER "generated_reports_project" BEFORE INSERT ON "generated_reports" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('projects', 'project_id');
CREATE TRIGGER "generated_reports_campaign" BEFORE INSERT ON "generated_reports" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_project('inspection_campaigns', 'campaign_id');
CREATE TRIGGER "generated_reports_author" BEFORE INSERT ON "generated_reports" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('users', 'created_by_id');

-- RF-165: chaves de API.
ALTER TABLE "api_tokens" ADD CONSTRAINT "api_tokens_ck" CHECK (
  length(btrim("name")) BETWEEN 1 AND 100 AND "token_hash" ~ '^[0-9a-f]{64}$' AND "prefix" ~ '^siigp_[0-9a-f]{4,10}$'
  AND ("expires_at" IS NULL OR "expires_at" > "created_at"));
CREATE TRIGGER "api_tokens_user" BEFORE INSERT ON "api_tokens" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('users', 'user_id');
CREATE TRIGGER "api_tokens_immutable" BEFORE UPDATE ON "api_tokens" FOR EACH ROW EXECUTE FUNCTION siigp_cols_immutable('organization_id', 'user_id', 'name', 'prefix', 'token_hash', 'expires_at', 'created_at');
CREATE OR REPLACE FUNCTION siigp_api_token_revoke() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'integrity: chaves de API não são apagadas (revogue a chave)' USING ERRCODE = '23514';
  END IF;
  IF OLD."revoked_at" IS NOT NULL AND NEW."revoked_at" IS DISTINCT FROM OLD."revoked_at" THEN
    RAISE EXCEPTION 'integrity: chave revogada não pode ser reativada' USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER "api_tokens_revoke" BEFORE UPDATE OR DELETE ON "api_tokens" FOR EACH ROW EXECUTE FUNCTION siigp_api_token_revoke();
