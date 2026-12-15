-- MOD-13 — regras do portal do cliente garantidas no banco.

ALTER TABLE "client_requests" ADD CONSTRAINT "client_requests_created_by_fk" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "client_requests" ADD CONSTRAINT "client_requests_triaged_by_fk" FOREIGN KEY ("triaged_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "client_requests" ADD CONSTRAINT "client_requests_occurrence_fk" FOREIGN KEY ("linked_occurrence_id") REFERENCES "field_occurrences"("id") ON DELETE RESTRICT;
CREATE TRIGGER "client_requests_public_code" BEFORE INSERT OR UPDATE ON "client_requests" FOR EACH ROW EXECUTE FUNCTION siigp_public_code('SOL-');
ALTER TABLE "client_requests" ADD CONSTRAINT "client_requests_public_code_format" CHECK ("public_code" ~ '^SOL-[0-9]{6,}$');
ALTER TABLE "client_requests" ADD CONSTRAINT "client_requests_text_ck" CHECK (length(btrim("title")) > 0 AND length(btrim("description")) > 0);
ALTER TABLE "client_requests" ADD CONSTRAINT "client_requests_file_ck" CHECK (("storage_key" IS NULL) = ("file_name" IS NULL) AND ("storage_key" IS NULL) = ("sha256" IS NULL));
-- Triagem: decisão identificada, com nota; "ligada" aponta para a ocorrência.
ALTER TABLE "client_requests" ADD CONSTRAINT "client_requests_triage_ck" CHECK (
  ("request_status" = 'RECEIVED') = ("triaged_at" IS NULL) AND ("triaged_at" IS NULL) = ("triaged_by_id" IS NULL)
  AND ("request_status" = 'RECEIVED' OR length(btrim(coalesce("triage_note", ''))) > 0)
  AND (("request_status" = 'LINKED') = ("linked_occurrence_id" IS NOT NULL)));
CREATE TRIGGER "client_requests_project" BEFORE INSERT ON "client_requests" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('projects', 'project_id');
CREATE TRIGGER "client_requests_immutable" BEFORE UPDATE ON "client_requests" FOR EACH ROW
  EXECUTE FUNCTION siigp_cols_immutable('organization_id', 'project_id', 'title', 'description', 'location_text', 'file_name', 'mime_type', 'size_bytes', 'sha256', 'storage_key', 'created_by_id', 'created_at');
CREATE OR REPLACE FUNCTION siigp_client_request_flow() RETURNS trigger AS $$
DECLARE p uuid;
BEGIN
  IF OLD."request_status" <> 'RECEIVED' AND NEW IS DISTINCT FROM OLD THEN
    RAISE EXCEPTION 'integrity: solicitação já triada não pode ser alterada' USING ERRCODE = '23514';
  END IF;
  IF NEW."linked_occurrence_id" IS NOT NULL THEN
    SELECT c."project_id" INTO p FROM "field_occurrences" o JOIN "inspection_records" r ON r."id" = o."record_id" JOIN "inspection_campaigns" c ON c."id" = r."campaign_id" WHERE o."id" = NEW."linked_occurrence_id";
    IF p IS DISTINCT FROM NEW."project_id" THEN RAISE EXCEPTION 'integrity: a ocorrência deve ser do mesmo empreendimento' USING ERRCODE = '23514'; END IF;
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER "client_requests_flow" BEFORE UPDATE ON "client_requests" FOR EACH ROW EXECUTE FUNCTION siigp_client_request_flow();
-- A solicitação nasce como recebida (o cliente não classifica nada).
CREATE OR REPLACE FUNCTION siigp_client_request_insert() RETURNS trigger AS $$
BEGIN
  IF NEW."request_status" <> 'RECEIVED' OR NEW."linked_occurrence_id" IS NOT NULL THEN
    RAISE EXCEPTION 'integrity: a solicitação nasce como recebida, para triagem técnica' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER "client_requests_insert" BEFORE INSERT ON "client_requests" FOR EACH ROW EXECUTE FUNCTION siigp_client_request_insert();
CREATE TRIGGER "client_requests_no_delete" BEFORE DELETE ON "client_requests" FOR EACH ROW EXECUTE FUNCTION siigp_no_delete();

ALTER TABLE "portal_comments" ADD CONSTRAINT "portal_comments_author_fk" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "portal_comments" ADD CONSTRAINT "portal_comments_ck" CHECK (length(btrim("body")) > 0 AND "entity_type" IN ('PROJECT', 'OCCURRENCE', 'ACTION', 'REQUEST'));
CREATE TRIGGER "portal_comments_project" BEFORE INSERT ON "portal_comments" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('projects', 'project_id');
CREATE TRIGGER "portal_comments_append_only" BEFORE UPDATE OR DELETE ON "portal_comments" FOR EACH ROW EXECUTE FUNCTION siigp_append_only();
