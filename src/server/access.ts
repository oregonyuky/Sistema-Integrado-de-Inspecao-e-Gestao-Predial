import type { NextRequest } from "next/server";
import { db } from "./db";
import type { Ctx } from "./context";
import { forbidden, notFound } from "./errors";
import { allows, classifyRoute, effectivePermissions, moduleLabels, operationLabels, type PermissionSet, type Profile } from "@/lib/permissions";

/**
 * MOD-14 — RF-153/158: bloqueio central na API por módulo, operação e empreendimento.
 * Contextos montados sem permissões (testes e tarefas internas) seguem só as verificações dos serviços.
 */

export async function accessFor(u: { id: string; organizationId: string; profile: Profile; role: "ADMIN" | "EDITOR" | "VIEWER"; allProjects: boolean; technicalReviewer: boolean }) {
  const [overrides, memberships] = await Promise.all([
    db.profilePermission.findMany({ where: { organizationId: u.organizationId, profile: u.profile } }),
    u.allProjects || u.profile === "ADMINISTRATOR" ? Promise.resolve([]) : db.projectMembership.findMany({ where: { userId: u.id, organizationId: u.organizationId }, select: { projectId: true } }),
  ]);
  const permissions: PermissionSet = effectivePermissions(u.profile, u.role, overrides, u.technicalReviewer);
  const projectScope = u.allProjects || u.profile === "ADMINISTRATOR" ? null : memberships.map((m) => m.projectId);
  return { permissions, projectScope };
}

/** Empreendimento acessível ao usuário? (sem escopo = todos da organização). */
export const canAccessProject = (ctx: Ctx, projectId: string) => !ctx.projectScope || ctx.projectScope.includes(projectId);
export function assertProjectAccess(ctx: Ctx, projectId: string, what = "Empreendimento") {
  if (!canAccessProject(ctx, projectId)) throw notFound(what);
}
export function requirePermission(ctx: Ctx, module: keyof typeof moduleLabels, op: keyof typeof operationLabels) {
  if (!allows(ctx.permissions, module, op)) throw forbidden(`Seu perfil não permite "${operationLabels[op].toLowerCase()}" em ${moduleLabels[module]}.`);
}

/** De uma entidade da URL até o empreendimento (para usuários com acesso só a empreendimentos liberados). */
const CAMP = (alias: string) => `JOIN "inspection_records" r ON r."id" = ${alias}."record_id" JOIN "inspection_campaigns" c ON c."id" = r."campaign_id"`;
const ENTITY_PROJECT: Record<string, string> = {
  campaigns: `SELECT "project_id" AS p FROM "inspection_campaigns" WHERE "id" = $1`,
  "inspection-records": `SELECT c."project_id" AS p FROM "inspection_records" r JOIN "inspection_campaigns" c ON c."id" = r."campaign_id" WHERE r."id" = $1`,
  "field-files/photo": `SELECT c."project_id" AS p FROM "field_photos" x ${CAMP("x")} WHERE x."id" = $1`,
  "field-files/audio": `SELECT c."project_id" AS p FROM "field_audios" x ${CAMP("x")} WHERE x."id" = $1`,
  "field-files/annotation": `SELECT c."project_id" AS p FROM "photo_annotations" a JOIN "field_photos" x ON x."id" = a."photo_id" ${CAMP("x")} WHERE a."id" = $1`,
  occurrences: `SELECT c."project_id" AS p FROM "field_occurrences" o ${CAMP("o")} WHERE o."id" = $1`,
  diagnoses: `SELECT c."project_id" AS p FROM "occurrence_diagnoses" d JOIN "field_occurrences" o ON o."id" = d."occurrence_id" ${CAMP("o")} WHERE d."id" = $1`,
  "priority-assessments": `SELECT c."project_id" AS p FROM "priority_assessments" d JOIN "field_occurrences" o ON o."id" = d."occurrence_id" ${CAMP("o")} WHERE d."id" = $1`,
  recommendations: `SELECT c."project_id" AS p FROM "technical_recommendations" d JOIN "field_occurrences" o ON o."id" = d."occurrence_id" ${CAMP("o")} WHERE d."id" = $1`,
  "occurrence-investigations": `SELECT c."project_id" AS p FROM "occurrence_investigations" d JOIN "field_occurrences" o ON o."id" = d."occurrence_id" ${CAMP("o")} WHERE d."id" = $1`,
  "occurrence-documents": `SELECT c."project_id" AS p FROM "occurrence_documents" d JOIN "field_occurrences" o ON o."id" = d."occurrence_id" ${CAMP("o")} WHERE d."id" = $1`,
  "diagnosis-scenarios": `SELECT c."project_id" AS p FROM "diagnosis_scenarios" s JOIN "occurrence_diagnoses" d ON d."id" = s."diagnosis_id" JOIN "field_occurrences" o ON o."id" = d."occurrence_id" ${CAMP("o")} WHERE s."id" = $1`,
  nonconformities: `SELECT "project_id" AS p FROM "document_nonconformities" WHERE "id" = $1`,
  documents: `SELECT "project_id" AS p FROM "documents" WHERE "id" = $1`,
  "document-requirements": `SELECT "project_id" AS p FROM "document_requirements" WHERE "id" = $1`,
  "document-versions": `SELECT d."project_id" AS p FROM "document_versions" v JOIN "documents" d ON d."id" = v."document_id" WHERE v."id" = $1`,
  "document-analyses": `SELECT d."project_id" AS p FROM "document_analyses" v JOIN "documents" d ON d."id" = v."document_id" WHERE v."id" = $1`,
  "document-links": `SELECT d."project_id" AS p FROM "document_links" v JOIN "documents" d ON d."id" = v."document_id" WHERE v."id" = $1`,
  anamnesis: `SELECT "project_id" AS p FROM "anamnesis_entries" WHERE "id" = $1`,
  evaluations: `SELECT "project_id" AS p FROM "technical_evaluations" WHERE "id" = $1`,
  components: `SELECT "project_id" AS p FROM "components" WHERE "id" = $1`,
  "component-photos": `SELECT c."project_id" AS p FROM "component_photos" x JOIN "components" c ON c."id" = x."component_id" WHERE x."id" = $1`,
  buildings: `SELECT "project_id" AS p FROM "buildings" WHERE "id" = $1`,
  locations: `SELECT "project_id" AS p FROM "locations" WHERE "id" = $1`,
  interventions: `SELECT "project_id" AS p FROM "interventions" WHERE "id" = $1`,
  history: `SELECT "project_id" AS p FROM "project_history" WHERE "id" = $1`,
  assignments: `SELECT "project_id" AS p FROM "project_responsible_assignments" WHERE "id" = $1`,
  "action-plans": `SELECT "project_id" AS p FROM "action_plans" WHERE "id" = $1`,
  actions: `SELECT p."project_id" AS p FROM "action_items" a JOIN "action_plans" p ON p."id" = a."plan_id" WHERE a."id" = $1`,
  "action-evidences": `SELECT p."project_id" AS p FROM "action_evidences" e JOIN "action_items" a ON a."id" = e."action_id" JOIN "action_plans" p ON p."id" = a."plan_id" WHERE e."id" = $1`,
  reports: `SELECT "project_id" AS p FROM "reports" WHERE "id" = $1`,
  "report-revisions": `SELECT r."project_id" AS p FROM "report_revisions" v JOIN "reports" r ON r."id" = v."report_id" WHERE v."id" = $1`,
  "maintenance-plans": `SELECT "project_id" AS p FROM "maintenance_plans" WHERE "id" = $1`,
  "maintenance-activities": `SELECT p."project_id" AS p FROM "maintenance_activities" a JOIN "maintenance_plans" p ON p."id" = a."plan_id" WHERE a."id" = $1`,
  "maintenance-executions": `SELECT p."project_id" AS p FROM "maintenance_executions" e JOIN "maintenance_activities" a ON a."id" = e."activity_id" JOIN "maintenance_plans" p ON p."id" = a."plan_id" WHERE e."id" = $1`,
  "maintenance-evidences": `SELECT p."project_id" AS p FROM "maintenance_evidences" v JOIN "maintenance_executions" e ON e."id" = v."execution_id" JOIN "maintenance_activities" a ON a."id" = e."activity_id" JOIN "maintenance_plans" p ON p."id" = a."plan_id" WHERE v."id" = $1`,
  "maintenance-plan-revisions": `SELECT p."project_id" AS p FROM "maintenance_plan_revisions" r JOIN "maintenance_plans" p ON p."id" = r."plan_id" WHERE r."id" = $1`,
  renovations: `SELECT "project_id" AS p FROM "renovations" WHERE "id" = $1`,
  "renovation-stages": `SELECT r."project_id" AS p FROM "renovation_stages" x JOIN "renovations" r ON r."id" = x."renovation_id" WHERE x."id" = $1`,
  "renovation-proposals": `SELECT r."project_id" AS p FROM "renovation_proposals" x JOIN "renovations" r ON r."id" = x."renovation_id" WHERE x."id" = $1`,
  "renovation-budget": `SELECT r."project_id" AS p FROM "renovation_budget_items" x JOIN "renovations" r ON r."id" = x."renovation_id" WHERE x."id" = $1`,
  "renovation-documents": `SELECT r."project_id" AS p FROM "renovation_documents" x JOIN "renovations" r ON r."id" = x."renovation_id" WHERE x."id" = $1`,
  "renovation-responsibles": `SELECT r."project_id" AS p FROM "renovation_responsibles" x JOIN "renovations" r ON r."id" = x."renovation_id" WHERE x."id" = $1`,
  "renovation-progress": `SELECT r."project_id" AS p FROM "renovation_progress" x JOIN "renovations" r ON r."id" = x."renovation_id" WHERE x."id" = $1`,
  "renovation-evidences": `SELECT r."project_id" AS p FROM "renovation_evidences" e JOIN "renovation_progress" x ON x."id" = e."progress_id" JOIN "renovations" r ON r."id" = x."renovation_id" WHERE e."id" = $1`,
  tasks: `SELECT "project_id" AS p FROM "task_assignments" WHERE "id" = $1`,
  publications: `SELECT "project_id" AS p FROM "publications" WHERE "id" = $1`,
  "generated-reports": `SELECT "project_id" AS p FROM "generated_reports" WHERE "id" = $1`,
};
/** Rotas de referência da organização (sem empreendimento) que usuários com escopo restrito podem acessar, se o perfil permitir. */
const ORG_LEVEL = new Set(["CATALOGO", "TAREFAS", "PORTAL"]);
const ORG_LEVEL_SEGMENTS = new Set(["responsibles", "users", "clients", "projects", "my-campaigns", "sync-conflicts", "tasks", "publications", "dashboard", "charts"]);

export async function projectOfEntity(segment: string, id: string, organizationId: string): Promise<string | null | undefined> {
  const sql = ENTITY_PROJECT[segment];
  if (!sql) return undefined;
  // A consulta é fixa (nada vem da URL além do identificador, passado como parâmetro).
  const rows = await db.$queryRawUnsafe<{ p: string; o: string }[]>(sql, id);
  void organizationId;
  return rows[0]?.p ?? null;
}

/** Chamado pelo wrapper de rotas antes do serviço. */
export async function authorizeRoute(req: NextRequest, ctx: Ctx) {
  if (!ctx.permissions) return;
  const a = classifyRoute(req.nextUrl.pathname, req.method);
  if (!a) {
    // Rota sem classificação: o cliente nunca acessa; os demais seguem as regras do serviço.
    if (ctx.profile === "CLIENT") throw forbidden("Seu perfil acessa apenas o portal do cliente.");
    return;
  }
  if (a.open) return;
  requirePermission(ctx, a.module, a.operation);
  if (!ctx.projectScope) return;
  if (a.projectId) return assertProjectAccess(ctx, a.projectId);
  if (a.entity) {
    const p = await projectOfEntity(a.entity.segment, a.entity.id, ctx.organizationId);
    if (p === undefined) {
      if (ORG_LEVEL.has(a.module) || ORG_LEVEL_SEGMENTS.has(a.entity.segment)) return;
      throw forbidden("Recurso não disponível para o seu acesso por empreendimento.");
    }
    if (p !== null) assertProjectAccess(ctx, p, "Registro");
    return;
  }
  const first = req.nextUrl.pathname.replace(/^\/api\//, "").split("/")[0];
  if (!ORG_LEVEL.has(a.module) && !ORG_LEVEL_SEGMENTS.has(first)) throw forbidden("Recurso não disponível para o seu acesso por empreendimento.");
}
