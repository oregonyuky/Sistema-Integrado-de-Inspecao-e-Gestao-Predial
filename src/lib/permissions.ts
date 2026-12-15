/**
 * MOD-14 — RF-152/153: perfis, módulos e operações. Compartilhado entre servidor (bloqueio na API) e telas.
 * A permissão efetiva = matriz do perfil (padrão abaixo ou ajuste da organização) E, para operações que alteram dados,
 * um usuário que não esteja marcado como "somente consulta".
 */

export const PROFILES = ["ADMINISTRATOR", "ENGINEER", "INSPECTOR", "REVIEWER", "CLIENT"] as const;
export type Profile = (typeof PROFILES)[number];
export const profileLabels: Record<Profile, string> = { ADMINISTRATOR: "Administrador", ENGINEER: "Engenheiro", INSPECTOR: "Inspetor", REVIEWER: "Revisor", CLIENT: "Cliente" };

export const MODULES = ["CADASTROS", "CATALOGO", "DOCUMENTOS", "CAMPO", "ANALISE", "ACOES", "LAUDOS", "MANUTENCAO", "REFORMAS", "TAREFAS", "PORTAL", "USUARIOS"] as const;
export type Module = (typeof MODULES)[number];
export const moduleLabels: Record<Module, string> = {
  CADASTROS: "Cadastros e estrutura", CATALOGO: "Catálogo, normas e configurações", DOCUMENTOS: "Documentos, anamnese e avaliações", CAMPO: "Campanhas e app de campo",
  ANALISE: "Ocorrências, prioridades e diagnósticos", ACOES: "Plano de ação", LAUDOS: "Laudos", MANUTENCAO: "Plano de manutenção", REFORMAS: "Reformas",
  TAREFAS: "Tarefas", PORTAL: "Publicação ao cliente e portal", USUARIOS: "Usuários, permissões e auditoria",
};

export const OPERATIONS = ["VIEW", "EDIT", "VALIDATE", "PUBLISH"] as const;
export type Operation = (typeof OPERATIONS)[number];
export const operationLabels: Record<Operation, string> = { VIEW: "Consultar", EDIT: "Incluir e alterar", VALIDATE: "Validar / aprovar", PUBLISH: "Publicar" };

type Matrix = Record<Module, Operation[]>;
const ALL: Operation[] = ["VIEW", "EDIT", "VALIDATE", "PUBLISH"];
const none = (): Matrix => Object.fromEntries(MODULES.map((m) => [m, []])) as unknown as Matrix;
const fill = (ops: Operation[], except: Module[] = []): Matrix => Object.fromEntries(MODULES.map((m) => [m, except.includes(m) ? [] : [...ops]])) as unknown as Matrix;

/** Matriz padrão. A organização pode ajustar cada célula (menos a do administrador em Usuários, que é fixa). */
export const DEFAULT_MATRIX: Record<Profile, Matrix> = {
  ADMINISTRATOR: fill(ALL),
  ENGINEER: { ...fill(["VIEW", "EDIT"], ["USUARIOS"]), LAUDOS: ["VIEW", "EDIT", "VALIDATE"] },
  INSPECTOR: { ...fill(["VIEW"], ["USUARIOS", "PORTAL", "LAUDOS", "REFORMAS"]), CAMPO: ["VIEW", "EDIT"], TAREFAS: ["VIEW", "EDIT"] },
  REVIEWER: { ...fill(["VIEW"], ["USUARIOS"]), ANALISE: ["VIEW", "EDIT", "VALIDATE"], ACOES: ["VIEW", "VALIDATE"], LAUDOS: ["VIEW", "VALIDATE"], TAREFAS: ["VIEW", "EDIT"], PORTAL: ["VIEW", "PUBLISH"] },
  CLIENT: { ...none(), PORTAL: ["VIEW", "EDIT"] },
};

/** Papel legado (consulta/edição/administração) usado pelas verificações já existentes nos serviços. */
export function roleFor(profile: Profile, readOnly: boolean): "ADMIN" | "EDITOR" | "VIEWER" {
  if (profile === "ADMINISTRATOR") return "ADMIN";
  if (profile === "CLIENT" || readOnly) return "VIEWER";
  return "EDITOR";
}
/** Perfis que, ao serem criados, só enxergam os empreendimentos liberados um a um. */
export const RESTRICTED_BY_DEFAULT: Profile[] = ["INSPECTOR", "CLIENT"];

export type PermissionSet = Partial<Record<Module, Operation[]>>;
export function effectivePermissions(profile: Profile, role: "ADMIN" | "EDITOR" | "VIEWER", overrides: { module: string; operation: string; allowed: boolean }[] = [], technicalReviewer = false): PermissionSet {
  const m: Record<string, Set<Operation>> = Object.fromEntries(MODULES.map((k) => [k, new Set(DEFAULT_MATRIX[profile][k])]));
  // A marca de profissional autorizado (revisor técnico, com registro) habilita a validação técnica.
  if (technicalReviewer && profile !== "CLIENT") for (const k of ["ANALISE", "ACOES", "LAUDOS"] as Module[]) m[k].add("VALIDATE");
  if (profile !== "ADMINISTRATOR") for (const o of overrides) {
    if (!(o.module in m) || !OPERATIONS.includes(o.operation as Operation)) continue;
    if (o.allowed) m[o.module].add(o.operation as Operation); else m[o.module].delete(o.operation as Operation);
  }
  const out: PermissionSet = {};
  for (const k of MODULES) {
    let ops = [...m[k]];
    if (role === "VIEWER" && profile !== "CLIENT") ops = ops.filter((x) => x === "VIEW");
    if (ops.length && !ops.includes("VIEW")) ops.unshift("VIEW");
    if (ops.length) out[k] = OPERATIONS.filter((x) => ops.includes(x));
  }
  return out;
}
export const allows = (p: PermissionSet | undefined, mod: Module, op: Operation) => !p || !!p[mod]?.includes(op);

// ── Mapeamento das rotas da API para módulo e operação (bloqueio central, RF-153) ──

const SEGMENT_MODULE: Record<string, Module> = {
  clients: "CADASTROS", projects: "CADASTROS", buildings: "CADASTROS", locations: "CADASTROS", components: "CADASTROS", "component-photos": "CADASTROS", "component-criteria": "CADASTROS",
  interventions: "CADASTROS", responsibles: "CADASTROS", assignments: "CADASTROS", history: "CADASTROS", attachments: "CADASTROS", "location-systems": "CADASTROS",
  "integrated-systems": "CADASTROS", "type-fields": "CATALOGO", users: "CADASTROS", audit: "CADASTROS",
  catalog: "CATALOGO", "catalog-norm-links": "CATALOGO", norms: "CATALOGO", "norm-editions": "CATALOGO", "norm-sections": "CATALOGO", options: "CATALOGO", classifications: "CATALOGO",
  criteria: "CATALOGO", manifestations: "CATALOGO", "document-types": "CATALOGO", instruments: "CATALOGO", "priority-criteria": "CATALOGO", "risk-methodologies": "CATALOGO", "report-templates": "CATALOGO",
  documents: "DOCUMENTOS", "document-requirements": "DOCUMENTOS", "document-versions": "DOCUMENTOS", "document-analyses": "DOCUMENTOS", "document-links": "DOCUMENTOS", anamnesis: "DOCUMENTOS", evaluations: "DOCUMENTOS",
  campaigns: "CAMPO", "inspection-records": "CAMPO", "field-files": "CAMPO", "sync-conflicts": "CAMPO", "my-campaigns": "CAMPO",
  occurrences: "ANALISE", diagnoses: "ANALISE", "diagnosis-scenarios": "ANALISE", "priority-assessments": "ANALISE", recommendations: "ANALISE", "occurrence-documents": "ANALISE",
  "occurrence-investigations": "ANALISE", nonconformities: "ANALISE", "immediate-risks": "ANALISE", "occurrence-comparison": "ANALISE", "pending-investigations": "ANALISE",
  "action-plans": "ACOES", actions: "ACOES", "action-evidences": "ACOES", "action-sources": "ACOES",
  reports: "LAUDOS", "report-revisions": "LAUDOS",
  "maintenance-plans": "MANUTENCAO", "maintenance-activities": "MANUTENCAO", "maintenance-executions": "MANUTENCAO", "maintenance-evidences": "MANUTENCAO", "maintenance-plan-revisions": "MANUTENCAO",
  renovations: "REFORMAS", "renovation-budget": "REFORMAS", "renovation-documents": "REFORMAS", "renovation-evidences": "REFORMAS", "renovation-progress": "REFORMAS",
  "renovation-proposals": "REFORMAS", "renovation-responsibles": "REFORMAS", "renovation-stages": "REFORMAS",
  tasks: "TAREFAS", publications: "PORTAL", portal: "PORTAL", dashboard: "CADASTROS",
  exports: "CADASTROS", imports: "CADASTROS", charts: "CADASTROS", "generated-reports": "LAUDOS",
  admin: "USUARIOS", "access-control": "USUARIOS", "audit-log": "USUARIOS",
};
/** Rotas que só exigem sessão (perfil próprio, notificações, pendências). */
const OPEN_SEGMENTS = new Set(["auth", "me", "notifications", "pending"]);
const VALIDATE_SUFFIX = new Set(["validate", "review", "issue"]);
const PUBLISH_SUFFIX = new Set(["approve", "reject"]);

export type RouteAccess = { open: true } | { open: false; module: Module; operation: Operation; projectId: string | null; entity: { segment: string; id: string } | null };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Classifica uma rota da API: módulo, operação e, quando der para saber pela URL, o empreendimento ou a entidade. */
export function classifyRoute(pathname: string, method: string): RouteAccess | null {
  const seg = pathname.replace(/^\/api\//, "").split("/").filter(Boolean);
  if (!seg.length || OPEN_SEGMENTS.has(seg[0])) return { open: true };
  let segment = seg[0];
  let projectId: string | null = null;
  let entity: { segment: string; id: string } | null = null;
  if (segment === "projects" && seg[1] && UUID.test(seg[1])) {
    projectId = seg[1];
    if (seg[2] && SEGMENT_MODULE[seg[2]]) segment = seg[2];
  } else if (segment === "field-files" && seg[2] && UUID.test(seg[2])) {
    entity = { segment: `field-files/${seg[1]}`, id: seg[2] };
  } else if (seg[1] && UUID.test(seg[1])) {
    entity = { segment, id: seg[1] };
  }
  const module = SEGMENT_MODULE[segment];
  if (!module) return null;
  const last = seg[seg.length - 1];
  const operation: Operation = method === "GET" || method === "HEAD" ? "VIEW" : PUBLISH_SUFFIX.has(last) && module === "PORTAL" ? "PUBLISH" : VALIDATE_SUFFIX.has(last) ? "VALIDATE" : "EDIT";
  return { open: false, module, operation, projectId, entity };
}
