-- MOD-14 — perfis dos usuários existentes e regras de governança no banco.

-- Usuários existentes: administrador → Administrador; demais → Engenheiro (o papel de consulta continua valendo).
UPDATE "users" SET "profile" = 'ADMINISTRATOR' WHERE "role" = 'ADMIN';
UPDATE "users" SET "profile" = 'ENGINEER' WHERE "role" <> 'ADMIN';

-- Coerência entre perfil e papel: administrador só com papel de administração; cliente sempre só consulta.
ALTER TABLE "users" ADD CONSTRAINT "users_profile_role_ck" CHECK (
  ("profile" = 'ADMINISTRATOR') = ("role" = 'ADMIN') AND ("profile" <> 'CLIENT' OR "role" = 'VIEWER'));
-- O revisor é um profissional autorizado (com registro); o cliente nunca valida.
ALTER TABLE "users" ADD CONSTRAINT "users_reviewer_ck" CHECK (
  ("profile" <> 'REVIEWER' OR ("technical_reviewer" AND length(btrim(coalesce("professional_registry", ''))) > 0)) AND ("profile" <> 'CLIENT' OR NOT "technical_reviewer"));

ALTER TABLE "project_memberships" ADD CONSTRAINT "project_memberships_created_by_fk" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
CREATE TRIGGER "project_memberships_project" BEFORE INSERT ON "project_memberships" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('projects', 'project_id');
CREATE TRIGGER "project_memberships_user" BEFORE INSERT ON "project_memberships" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('users', 'user_id');

ALTER TABLE "profile_permissions" ADD CONSTRAINT "profile_permissions_updated_by_fk" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "profile_permissions" ADD CONSTRAINT "profile_permissions_ck" CHECK (
  "operation" IN ('VIEW', 'EDIT', 'VALIDATE', 'PUBLISH') AND "profile" <> 'ADMINISTRATOR'
  AND "module" IN ('CADASTROS', 'CATALOGO', 'DOCUMENTOS', 'CAMPO', 'ANALISE', 'ACOES', 'LAUDOS', 'MANUTENCAO', 'REFORMAS', 'TAREFAS', 'PORTAL', 'USUARIOS'));
-- O cliente nunca recebe acesso aos módulos internos.
ALTER TABLE "profile_permissions" ADD CONSTRAINT "profile_permissions_client_ck" CHECK ("profile" <> 'CLIENT' OR "module" = 'PORTAL' OR NOT "allowed");

-- Tarefas
ALTER TABLE "task_assignments" ADD CONSTRAINT "task_assignments_created_by_fk" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
CREATE TRIGGER "task_assignments_public_code" BEFORE INSERT OR UPDATE ON "task_assignments" FOR EACH ROW EXECUTE FUNCTION siigp_public_code('TAR-');
ALTER TABLE "task_assignments" ADD CONSTRAINT "task_assignments_public_code_format" CHECK ("public_code" ~ '^TAR-[0-9]{6,}$');
ALTER TABLE "task_assignments" ADD CONSTRAINT "task_assignments_title_ck" CHECK (length(btrim("title")) > 0);
ALTER TABLE "task_assignments" ADD CONSTRAINT "task_assignments_done_ck" CHECK (("task_status" = 'OPEN') = ("completed_at" IS NULL));
CREATE TRIGGER "task_assignments_project" BEFORE INSERT ON "task_assignments" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('projects', 'project_id');
CREATE TRIGGER "task_assignments_campaign" BEFORE INSERT OR UPDATE ON "task_assignments" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_project('inspection_campaigns', 'campaign_id');
CREATE TRIGGER "task_assignments_assignee_org" BEFORE INSERT OR UPDATE ON "task_assignments" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('users', 'assignee_id');
CREATE TRIGGER "task_assignments_immutable" BEFORE UPDATE ON "task_assignments" FOR EACH ROW EXECUTE FUNCTION siigp_cols_immutable('organization_id', 'project_id', 'created_by_id', 'created_at');
CREATE TRIGGER "task_assignments_no_delete" BEFORE DELETE ON "task_assignments" FOR EACH ROW EXECUTE FUNCTION siigp_no_delete();

-- O responsável da tarefa precisa enxergar o empreendimento.
CREATE OR REPLACE FUNCTION siigp_task_assignee_access() RETURNS trigger AS $$
DECLARE ok boolean;
BEGIN
  SELECT u."status" = 'ACTIVE' AND u."profile" <> 'CLIENT' AND (u."all_projects" OR EXISTS (SELECT 1 FROM "project_memberships" m WHERE m."user_id" = u."id" AND m."project_id" = NEW."project_id"))
    INTO ok FROM "users" u WHERE u."id" = NEW."assignee_id";
  IF NOT coalesce(ok, false) THEN RAISE EXCEPTION 'integrity: o responsável pela tarefa precisa ter acesso ao empreendimento' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER "task_assignments_assignee_access" BEFORE INSERT OR UPDATE OF "assignee_id" ON "task_assignments" FOR EACH ROW EXECUTE FUNCTION siigp_task_assignee_access();

-- Notificações: só a leitura muda.
CREATE TRIGGER "notifications_user" BEFORE INSERT ON "notifications" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('users', 'user_id');
CREATE TRIGGER "notifications_immutable" BEFORE UPDATE ON "notifications" FOR EACH ROW EXECUTE FUNCTION siigp_cols_immutable('organization_id', 'user_id', 'kind', 'title', 'body', 'link', 'created_at');

-- Publicação (RF-157): uma solicitação ou publicação vigente por item; decisões e retiradas identificadas.
ALTER TABLE "publications" ADD CONSTRAINT "publications_requested_by_fk" FOREIGN KEY ("requested_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "publications" ADD CONSTRAINT "publications_decided_by_fk" FOREIGN KEY ("decided_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
ALTER TABLE "publications" ADD CONSTRAINT "publications_withdrawn_by_fk" FOREIGN KEY ("withdrawn_by_id") REFERENCES "users"("id") ON DELETE RESTRICT;
CREATE UNIQUE INDEX "publications_one_current" ON "publications" ("entity_type", "entity_id") WHERE "state" IN ('REQUESTED', 'PUBLISHED');
ALTER TABLE "publications" ADD CONSTRAINT "publications_decision_ck" CHECK (
  ("state" = 'REQUESTED') = ("decided_at" IS NULL) AND ("decided_at" IS NULL) = ("decided_by_id" IS NULL)
  AND ("state" <> 'REJECTED' OR length(btrim(coalesce("decision_note", ''))) > 0)
  AND (("state" = 'WITHDRAWN') = ("withdrawn_at" IS NOT NULL)) AND ("state" <> 'WITHDRAWN' OR (length(btrim(coalesce("withdraw_reason", ''))) > 0 AND "withdrawn_by_id" IS NOT NULL)));
CREATE TRIGGER "publications_project" BEFORE INSERT ON "publications" FOR EACH ROW EXECUTE FUNCTION siigp_ref_same_org('projects', 'project_id');
CREATE TRIGGER "publications_immutable" BEFORE UPDATE ON "publications" FOR EACH ROW
  EXECUTE FUNCTION siigp_cols_immutable('organization_id', 'project_id', 'entity_type', 'entity_id', 'request_note', 'requested_by_id', 'requested_at');
CREATE OR REPLACE FUNCTION siigp_publication_flow() RETURNS trigger AS $$
BEGIN
  IF OLD."state" IN ('REJECTED', 'WITHDRAWN') THEN RAISE EXCEPTION 'integrity: decisão de publicação encerrada não pode ser alterada' USING ERRCODE = '23514'; END IF;
  IF OLD."state" = 'PUBLISHED' AND NEW."state" <> 'WITHDRAWN' AND NEW."state" <> 'PUBLISHED' THEN RAISE EXCEPTION 'integrity: publicação só pode ser retirada' USING ERRCODE = '23514'; END IF;
  IF OLD."state" = 'PUBLISHED' AND (NEW."decided_by_id" IS DISTINCT FROM OLD."decided_by_id" OR NEW."decided_at" IS DISTINCT FROM OLD."decided_at" OR NEW."decision_note" IS DISTINCT FROM OLD."decision_note") THEN
    RAISE EXCEPTION 'integrity: a aprovação registrada não pode ser alterada' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER "publications_flow" BEFORE UPDATE ON "publications" FOR EACH ROW EXECUTE FUNCTION siigp_publication_flow();
CREATE TRIGGER "publications_no_delete" BEFORE DELETE ON "publications" FOR EACH ROW EXECUTE FUNCTION siigp_no_delete();

-- Compatibilidade: cadastro que informa só o papel de administração recebe o perfil Administrador.
CREATE OR REPLACE FUNCTION siigp_user_default_profile() RETURNS trigger AS $$
BEGIN
  IF NEW."role" = 'ADMIN' AND NEW."profile" = 'ENGINEER' THEN NEW."profile" := 'ADMINISTRATOR'; END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER "users_default_profile" BEFORE INSERT ON "users" FOR EACH ROW EXECUTE FUNCTION siigp_user_default_profile();
