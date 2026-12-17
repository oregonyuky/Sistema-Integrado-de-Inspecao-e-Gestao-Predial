/**
 * Cenário de exemplo gerado pelos serviços do sistema (todas as regras valem).
 * Usado só para GERAR o arquivo SQL de dados de exemplo (scripts/exemplo/gerar-sql.py);
 * grava em scripts/exemplo/captura.json cada comando de escrita enviado ao PostgreSQL.
 * Não cria arquivos (fotos/anexos), porque um SQL não leva arquivos.
 */
import "dotenv/config";
import fs from "node:fs";
import pg from "pg";

// ── Captura das escritas ──
type Cap = { text: string; values: unknown[] };
const captured: Cap[] = [];
const origQuery = pg.Client.prototype.query as (...a: unknown[]) => unknown;
(pg.Client.prototype as unknown as { query: (...a: unknown[]) => unknown }).query = function (this: unknown, ...args: unknown[]) {
  const a0 = args[0] as string | { text?: string; values?: unknown[] };
  const text = typeof a0 === "string" ? a0 : a0?.text ?? "";
  const values = (typeof a0 === "string" ? (Array.isArray(args[1]) ? args[1] : []) : a0?.values ?? []) as unknown[];
  if (/^\s*(INSERT|UPDATE|DELETE)\b/i.test(text) && !/_prisma_migrations/.test(text)) captured.push({ text, values: values.map(ser) });
  return origQuery.apply(this, args);
};
function ser(v: unknown): unknown {
  if (v instanceof Date) return { $date: v.toISOString() };
  if (Buffer.isBuffer(v)) return { $bytes: v.toString("hex") };
  if (typeof v === "bigint") return { $num: v.toString() };
  return v;
}

async function main() {
  const { db } = await import("../../src/server/db");
  const { accessFor } = await import("../../src/server/access");
  const { createClient } = await import("../../src/server/services/clients");
  const { createProject } = await import("../../src/server/services/projects");
  const { createBuilding } = await import("../../src/server/services/buildings");
  const { createLocation } = await import("../../src/server/services/locations");
  const { createCatalogItem } = await import("../../src/server/services/catalog");
  const { createCriterion } = await import("../../src/server/services/criteria");
  const { createClassification, createManifestation } = await import("../../src/server/services/manifestations");
  const { selectProjectSystem } = await import("../../src/server/services/project-systems");
  const { createComponent } = await import("../../src/server/services/components");
  const { createAssignment, createResponsible } = await import("../../src/server/services/responsibles");
  const { createHistory } = await import("../../src/server/services/history");
  const { createIntervention } = await import("../../src/server/services/interventions");
  const { createAnamnesis } = await import("../../src/server/services/anamnesis");
  const { createEvaluation } = await import("../../src/server/services/evaluations");
  const { applyDefaultChecklist, listRequirements, setRequirementStatus, listDocumentTypes } = await import("../../src/server/services/documents");
  const { createCampaign, generateRoute, setCampaignStatus, createInstrument } = await import("../../src/server/services/campaigns");
  const { campaignPackage, syncOps } = await import("../../src/server/services/field-sync");
  const occ = await import("../../src/server/services/occurrences");
  const pri = await import("../../src/server/services/priorities");
  const act = await import("../../src/server/services/actions");
  const mnt = await import("../../src/server/services/maintenance");
  const ren = await import("../../src/server/services/renovations");
  const rep = await import("../../src/server/services/reports");
  const usr = await import("../../src/server/services/users");
  const portal = await import("../../src/server/services/portal");
  const { ensureDefaults } = await import("../../src/server/services/options");
  type Ctx = import("../../src/server/context").Ctx;

  const adminUser = await db.user.findFirstOrThrow({ where: { role: "ADMIN" }, orderBy: { createdAt: "asc" } });
  const admin: Ctx = { organizationId: adminUser.organizationId, userId: adminUser.id, role: "ADMIN" };
  const org = admin.organizationId;
  const ctxOf = async (id: string): Promise<Ctx> => {
    const u = await db.user.findUniqueOrThrow({ where: { id } });
    const a = await accessFor(u);
    return { organizationId: u.organizationId, userId: u.id, role: u.role, profile: u.profile, permissions: a.permissions, projectScope: a.projectScope };
  };
  const uid = () => crypto.randomUUID();
  const T0 = new Date();
  const day = (n: number) => new Date(T0.getTime() + n * 864e5).toISOString().slice(0, 10);
  const at = (n: number, h = 10) => new Date(Date.parse(`${day(n)}T${String(h).padStart(2, "0")}:00:00-03:00`)).toISOString();
  const SENHA = "Siigp-Exemplo-2026";

  // ═════════ Catálogo técnico (no SQL vira "criar se não existir") ═════════
  const SYSTEMS: [string, string, [string, string][]][] = [
    ["ELE", "Instalações elétricas", [["QDG", "Quadro geral de distribuição"], ["QD", "Quadro de distribuição"], ["GER", "Gerador"], ["LUM", "Luminária de emergência"]]],
    ["HID", "Instalações hidrossanitárias", [["BOM", "Bomba de recalque"], ["RES", "Reservatório"], ["REG", "Registro / válvula"], ["TUB", "Tubulação"]]],
    ["SPDA", "Proteção contra descargas atmosféricas", [["CAP", "Captor"], ["ATR", "Aterramento"]]],
    ["INC", "Prevenção e combate a incêndio", [["EXT", "Extintor de incêndio"], ["HID-INC", "Hidrante"], ["ALM", "Central de alarme"]]],
    ["ELV", "Transporte vertical", [["ELEV", "Elevador"]]],
    ["EST", "Sistema estrutural", [["PIL", "Pilares"], ["VIG", "Vigas"], ["LAJ", "Lajes"]]],
    ["ENV", "Envoltória e estrutura", [["FAC", "Fachada"], ["COB", "Cobertura / telhado"], ["IMP", "Impermeabilização"]]],
  ];
  const sys: Record<string, string> = {}; const typ: Record<string, string> = {};
  for (const [code, name, types] of SYSTEMS) {
    sys[code] = (await createCatalogItem(admin, { kind: "SYSTEM", parentId: null, code, name })).id;
    for (const [c, n] of types) typ[`${code}.${c}`] = (await createCatalogItem(admin, { kind: "TYPE", parentId: sys[code], code: `${code}.${c}`, name: n })).id;
  }
  const crit: Record<string, string> = {};
  for (const [t, c, label, responseType, extra] of [
    ["INC.EXT", "LACRE", "Lacre de segurança intacto?", "YES_NO", {}], ["INC.EXT", "CARGA", "Carga dentro da validade?", "YES_NO", {}],
    ["ELE.QDG", "TERM", "Conexões sem sinais de aquecimento?", "PASS_FAIL", {}], ["ELE.QDG", "TEMP", "Temperatura no barramento", "NUMBER", { unit: "°C", maxValue: "70" }],
    ["HID.BOM", "RUIDO", "Ruído / vibração anormal?", "YES_NO", {}],
  ] as [string, string, string, string, Record<string, unknown>][]) crit[`${t}.${c}`] = (await createCriterion(admin, typ[t], { code: c, label, responseType, required: true, ...extra })).id;
  const cls: Record<string, string> = {};
  for (const [code, name, kind, level] of [["GRAV-BAIXA", "Baixa", "SEVERITY", 1], ["GRAV-MEDIA", "Média", "SEVERITY", 2], ["GRAV-ALTA", "Alta", "SEVERITY", 3],
    ["ORIG-USO", "Uso e desgaste", "ORIGIN", null], ["ORIG-EXEC", "Falha de execução", "ORIGIN", null], ["ORIG-MANUT", "Falta de manutenção", "ORIGIN", null],
    ["URG-IMED", "Imediata", "URGENCY", 4], ["URG-CURTO", "Curto prazo", "URGENCY", 3], ["URG-PROG", "Programável", "URGENCY", 1]] as [string, string, string, number | null][])
    cls[code] = (await createClassification(admin, { code, name, kind, level })).id;
  const man: Record<string, string> = {};
  for (const [code, name, description, c] of [
    ["FISSURA", "Fissura", "Abertura linear na superfície do elemento.", ["GRAV-MEDIA", "ORIG-EXEC"]], ["CORROSAO", "Corrosão", "Deterioração de metais por ação do meio.", ["GRAV-ALTA", "ORIG-MANUT"]],
    ["INFILTR", "Infiltração", "Penetração indevida de umidade.", ["GRAV-MEDIA", "URG-CURTO"]], ["VAZAMENTO", "Vazamento", "Perda de fluido em tubulação ou equipamento.", ["URG-IMED"]],
    ["DESGASTE", "Desgaste", "Perda de material ou desempenho por uso.", ["ORIG-USO", "URG-PROG"]],
    ["DESTAC", "Destacamento de revestimento", "Perda de aderência de pastilhas, cerâmicas ou reboco.", ["GRAV-ALTA", "URG-CURTO"]],
    ["EFLOR", "Eflorescência", "Depósito de sais na superfície por migração de umidade.", ["GRAV-BAIXA", "URG-PROG"]],
  ] as [string, string, string, string[]][]) man[code] = (await createManifestation(admin, { code, name, description, classificationIds: c.map((k) => cls[k]) })).id;
  await ensureDefaults(db, org, "IRREGULARITY_TYPE"); await ensureDefaults(db, org, "INTERVENTION_TYPE");
  const opt = async (list: string, code: string) => (await db.optionItem.findFirstOrThrow({ where: { organizationId: org, list: list as never, code } })).id;
  const crits = await pri.listPriorityCriteria(admin);
  const critOf = (lvl: string) => crits.find((c) => c.level === lvl)!.id;

  // ═════════ Equipe ═════════
  const eng = await usr.adminCreateUser(admin, { name: "Eng. Ricardo Almeida", email: "ricardo.almeida@exemplo.siigp", password: SENHA, profile: "ENGINEER", professionalRegistry: "CREA-SP 5061234567", technicalReviewer: false, allProjects: true });
  const rev = await usr.adminCreateUser(admin, { name: "Eng. Patrícia Nogueira", email: "patricia.nogueira@exemplo.siigp", password: SENHA, profile: "REVIEWER", professionalRegistry: "CREA-SP 5069876543", allProjects: true });
  const insUser = await usr.adminCreateUser(admin, { name: "Téc. Marcos Lima", email: "marcos.lima@exemplo.siigp", password: SENHA, profile: "INSPECTOR", allProjects: true });
  const E = await ctxOf(eng.id); const R = await ctxOf(rev.id); const I = await ctxOf(insUser.id);
  const resp: Record<string, string> = {};
  for (const [k, name] of [["ele", "Eletro Paulista Instalações Ltda"], ["hid", "HidroServ Manutenção Predial"], ["fac", "Fachadas Brasil Engenharia"], ["inc", "Fogo Zero Prevenção"], ["elv", "Elevadores Alfa Ltda"], ["adm", "Prime Administradora de Condomínios"]])
    resp[k] = (await createResponsible(admin, { name })).id;
  for (const [code, name, sn] of [["TERM-01", "Termômetro infravermelho", "TI-2291"], ["UMID-01", "Medidor de umidade de contato", "MU-0042"], ["FISS-01", "Fissurômetro", "FS-118"], ["TERMO-CAM", "Câmera termográfica", "TC-7710"]])
    await createInstrument(admin, { code, name, manufacturer: "Instrumentos Exemplo", serialNumber: sn, calibratedOn: day(-200), calibrationDueOn: day(165) });

  // ═════════ Empreendimentos ═════════
  type Loc = Record<string, string>;
  async function estrutura(pid: string, buildings: { code: string; name: string; type: string; floors: [string, string, string, number][]; rooms?: [string, string, string, string][] }[], externas: [string, string][]) {
    const loc: Loc = {};
    for (const b of buildings) {
      const bb = await createBuilding(admin, pid, { code: b.code, name: b.name, buildingType: b.type });
      loc[`bld:${b.code}`] = bb.id;
      for (const [code, name, kind, order] of b.floors) loc[`${b.code}/${code}`] = (await createLocation(admin, pid, { buildingId: bb.id, code, name, locationType: "FLOOR", floorKind: kind, floorOrder: order })).id;
      for (const [floor, code, name, type] of b.rooms ?? []) loc[`${b.code}/${code}`] = (await createLocation(admin, pid, { parentLocationId: loc[`${b.code}/${floor}`], code, name, locationType: type, areaClass: "COMMON" })).id;
    }
    for (const [code, name] of externas) loc[code] = (await createLocation(admin, pid, { code, name, locationType: "EXTERNAL_AREA", areaClass: "COMMON" })).id;
    return loc;
  }
  type Comp = [string, string, string, string | null, string | null, string | null, string | null];
  async function componentes(pid: string, loc: Loc, list: Comp[]) {
    const ids: Record<string, string> = {};
    const systems = new Set(list.map(([t]) => t.split(".")[0]));
    for (const s of systems) await selectProjectSystem(admin, pid, { systemId: sys[s] });
    for (const [t, name, l, tag, mf, model, inst] of list) {
      const c = await createComponent(admin, pid, { typeId: typ[t], name, locationId: loc[l] ?? loc[`${l}/T`] ?? null, tag, manufacturer: mf, model, installedOn: inst });
      ids[tag ?? name] = c.id;
    }
    return ids;
  }

  // ---------- 1. Residencial ----------
  const cli1 = await createClient(admin, { personType: "LEGAL_ENTITY", name: "Condomínio Residencial Jardim das Acácias", tradeName: "Jardim das Acácias", document: "28456713000183", email: "sindico@jardimdasacacias.example", phone: "(11) 4002-1001", city: "São Paulo", state: "SP", contactName: "Helena Martins" });
  const p1 = await createProject(admin, {
    clientId: cli1.id, code: "ACACIAS", name: "Condomínio Residencial Jardim das Acácias", projectType: "RESIDENTIAL_VERTICAL",
    addressLine: "Rua das Acácias", addressNumber: "480", district: "Vila Mariana", city: "São Paulo", state: "SP", zipCode: "04101-000", latitude: -23.5887, longitude: -46.6369,
    description: "Condomínio com duas torres de 10 pavimentos, 80 apartamentos, subsolo de garagem e área de lazer.",
    characteristics: { constructionYear: 2006, landAreaM2: 6400, builtAreaM2: 18200, useType: "RESIDENTIAL", constructionTypology: "Concreto armado, vedação em blocos cerâmicos, fachada com pastilhas" },
  });
  const floors10 = (): [string, string, string, number][] => [["SS1", "Subsolo", "BASEMENT", -1], ["T", "Térreo", "GROUND", 0], ...Array.from({ length: 10 }, (_, i) => [`P${i + 1}`, `${i + 1}º pavimento`, "STANDARD", i + 1] as [string, string, string, number]), ["COB", "Cobertura", "ROOF", 11]];
  const L1 = await estrutura(p1.id, [
    { code: "TA", name: "Torre A", type: "TOWER", floors: floors10(), rooms: [["SS1", "GAR", "Garagem", "ROOM"], ["SS1", "BOMBAS", "Sala de bombas", "TECHNICAL_AREA"], ["T", "HALL", "Hall de entrada", "CIRCULATION"], ["T", "SALAO", "Salão de festas", "ROOM"], ["COB", "CASAMAQ", "Casa de máquinas", "TECHNICAL_AREA"], ["COB", "BARR", "Barrilete", "TECHNICAL_AREA"]] },
    { code: "TB", name: "Torre B", type: "TOWER", floors: floors10(), rooms: [["SS1", "GER", "Sala do gerador", "TECHNICAL_AREA"], ["T", "HALL", "Hall de entrada", "CIRCULATION"], ["COB", "CASAMAQ", "Casa de máquinas", "TECHNICAL_AREA"], ["COB", "BARR", "Barrilete", "TECHNICAL_AREA"]] },
  ], [["PISCINA", "Piscina"], ["PLAY", "Playground"], ["GUARITA", "Guarita"], ["QUADRA", "Quadra poliesportiva"]]);
  const C1 = await componentes(p1.id, L1, [
    ["ELE.QDG", "Quadro geral de baixa tensão", "TA/BOMBAS", "QGBT-A", "WEG", "QGBT-1000", "2006-08-10"], ["ELE.QDG", "Quadro geral de baixa tensão", "TB/GER", "QGBT-B", "WEG", "QGBT-1000", "2006-08-10"],
    ["ELE.GER", "Gerador a diesel 180 kVA", "TB/GER", "GER-01", "Stemac", "GS180", "2015-03-02"],
    ["ELE.QD", "Quadro de distribuição do hall — Torre A", "TA/HALL", "QD-TA-T", "Siemens", "8GB", "2006-08-10"], ["ELE.QD", "Quadro de distribuição do hall — Torre B", "TB/HALL", "QD-TB-T", "Siemens", "8GB", "2006-08-10"],
    ["ELE.LUM", "Luminárias de emergência — escadas Torre A", "TA/T", "LE-TA", "Intelbras", "LEA 150", "2021-02-01"], ["ELE.LUM", "Luminárias de emergência — escadas Torre B", "TB/T", "LE-TB", "Intelbras", "LEA 150", "2021-02-01"],
    ["HID.BOM", "Bomba de recalque 1", "TA/BOMBAS", "BR-01", "Schneider", "BC-92", "2018-05-20"], ["HID.BOM", "Bomba de recalque 2", "TA/BOMBAS", "BR-02", "Schneider", "BC-92", "2018-05-20"],
    ["HID.RES", "Reservatório inferior", "TA/SS1", "RI-01", null, null, "2006-06-01"], ["HID.RES", "Reservatório superior — Torre A", "TA/BARR", "RS-A", null, null, "2006-06-01"], ["HID.RES", "Reservatório superior — Torre B", "TB/BARR", "RS-B", null, null, "2006-06-01"],
    ["HID.TUB", "Prumada de água fria — Torre A", "TA/T", "PRU-AF-A", null, null, "2006-06-01"], ["HID.REG", "Registro geral de entrada", "GUARITA", "REG-01", "Docol", null, "2006-06-01"],
    ["INC.EXT", "Extintor PQS 6 kg — hall Torre A", "TA/HALL", "EXT-TA-01", "Kidde", "PQS 6kg", "2025-09-01"], ["INC.EXT", "Extintor PQS 6 kg — garagem", "TA/GAR", "EXT-GAR-01", "Kidde", "PQS 6kg", "2025-09-01"],
    ["INC.EXT", "Extintor CO2 6 kg — sala do gerador", "TB/GER", "EXT-GER-01", "Kidde", "CO2 6kg", "2025-09-01"], ["INC.HID-INC", "Hidrante do térreo — Torre A", "TA/T", "HID-TA-T", null, null, "2006-08-01"],
    ["INC.ALM", "Central de alarme de incêndio", "GUARITA", "CAI-01", "Intelbras", "CIE 1125", "2019-04-10"],
    ["ELV.ELEV", "Elevador social — Torre A", "TA/CASAMAQ", "EL-A1", "Atlas Schindler", "3300", "2006-09-01"], ["ELV.ELEV", "Elevador de serviço — Torre A", "TA/CASAMAQ", "EL-A2", "Atlas Schindler", "3300", "2006-09-01"],
    ["ELV.ELEV", "Elevador social — Torre B", "TB/CASAMAQ", "EL-B1", "Atlas Schindler", "3300", "2006-09-01"], ["ELV.ELEV", "Elevador de serviço — Torre B", "TB/CASAMAQ", "EL-B2", "Atlas Schindler", "3300", "2006-09-01"],
    ["SPDA.CAP", "Captores da cobertura — Torre A", "TA/COB", "SPDA-A", null, null, "2006-08-01"], ["SPDA.CAP", "Captores da cobertura — Torre B", "TB/COB", "SPDA-B", null, null, "2006-08-01"], ["SPDA.ATR", "Malha de aterramento", "PLAY", "ATR-01", null, null, "2006-05-01"],
    ["ENV.FAC", "Fachada norte — Torre A", "TA", "FAC-AN", null, null, "2006-09-01"], ["ENV.FAC", "Fachada sul — Torre B", "TB", "FAC-BS", null, null, "2006-09-01"],
    ["ENV.COB", "Cobertura — Torre A", "TA/COB", "COB-A", null, null, "2006-09-01"], ["ENV.IMP", "Impermeabilização da laje da piscina", "PISCINA", "IMP-PISC", null, null, "2012-11-01"],
    ["EST.PIL", "Pilares da garagem", "TA/GAR", "PIL-GAR", null, null, "2006-03-01"], ["EST.LAJ", "Laje do térreo sobre a garagem", "TA/GAR", "LAJ-T", null, null, "2006-03-01"],
  ]);
  await createAssignment(admin, p1.id, { responsible: { name: "Helena Martins", email: "helena.martins@exemplo.siigp", phone: "(11) 98888-1001" }, role: "SYNDIC", startDate: day(-500) });
  await createAssignment(admin, p1.id, { responsible: { name: "Prime Administradora de Condomínios", companyName: "Prime Adm. Ltda" }, role: "ADMINISTRATOR", startDate: "2019-01-01" });
  for (const [category, title, occurredOn, description] of [["CONSTRUCTION", "Habite-se emitido", "2006-11-30", "Conclusão da obra e entrega das 80 unidades."], ["RENOVATION", "Pintura das áreas comuns", "2016-04-10", null], ["RELEVANT_INTERVENTION", "Troca das bombas de recalque", "2018-05-20", "Substituição das duas bombas por modelos de maior rendimento."], ["INCIDENT", "Queda de pastilhas na fachada norte", day(-420), "Pastilhas caíram sobre a calçada lateral; área isolada pela administração."]] as [string, string, string, string | null][])
    await createHistory(admin, p1.id, { category, title, occurredOn, description });
  await createIntervention(admin, p1.id, { typeId: await opt("INTERVENTION_TYPE", "MANUTENCAO"), name: "Troca das bombas de recalque", progress: "DONE", startDate: "2018-05-15", endDate: "2018-05-20", componentIds: [C1["BR-01"], C1["BR-02"]] });
  await createIntervention(admin, p1.id, { typeId: await opt("INTERVENTION_TYPE", "REFORMA"), name: "Modernização da central de alarme", progress: "DONE", startDate: "2019-04-01", endDate: "2019-04-10", componentIds: [C1["CAI-01"]] });
  for (const a of [
    { category: "MAINTENANCE", source: "INTERVIEW", title: "Limpeza dos reservatórios", description: "A síndica informou que a limpeza dos reservatórios é semestral, feita pela HidroServ, com comprovantes na administração.", periodText: "desde 2019", informantName: "Helena Martins", informantRole: "Síndica" },
    { category: "OTHER", source: "INTERVIEW", title: "Infiltração recorrente no salão de festas", description: "Manchas no teto do salão aparecem após chuvas fortes desde 2023; a impermeabilização da piscina, acima, nunca foi refeita.", periodText: "desde 2023", informantName: "Zelador Antônio", informantRole: "Zelador" },
    { category: "USE", source: "SITE_VISIT", title: "Garagem usada como depósito", description: "Parte da garagem do subsolo guarda móveis e materiais de obra junto ao quadro geral, dificultando o acesso.", periodText: "observado na vistoria" },
    { category: "RENOVATION", source: "INTERVIEW", title: "Reformas em apartamentos sem ART", description: "Moradores relatam troca de pisos e remoção de paredes em apartamentos, sem registro de ART/RRT na administração.", informantName: "Helena Martins", informantRole: "Síndica" },
  ]) await createAnamnesis(admin, p1.id, a);
  await createEvaluation(admin, p1.id, { kind: "MAINTENANCE", title: "Avaliação da manutenção predial", evaluatedOn: day(-15), campaignRef: "Inspeção predial 2026",
    basis: "Analisados os contratos de manutenção, comprovantes de limpeza dos reservatórios e relatos da síndica.", unavailableInfo: "Plano de manutenção formal conforme ABNT NBR 5674.", limitations: "Unidades privativas não vistoriadas.",
    recommendations: [{ text: "Elaborar o plano de manutenção conforme a ABNT NBR 5674.", priority: "HIGH" }, { text: "Manter os relatórios de manutenção dos elevadores arquivados.", priority: "MEDIUM" }] });
  await applyDefaultChecklist(admin, p1.id);
  const reqs1 = (await listRequirements(admin, p1.id)).items;
  const dtypes = await listDocumentTypes(admin, { status: "ACTIVE" });
  const reqOf = (list: typeof reqs1, code: string) => list.find((r) => r.documentType.id === dtypes.find((t) => t.code === code)?.id);
  for (const [code, st] of [["LAUDO_SPDA", "REQUESTED"], ["CERT_BOMBEIROS", "REQUESTED"], ["MANUAL_USO", "REQUESTED"]] as const) {
    const r = reqOf(reqs1, code); if (r) await setRequirementStatus(admin, r.id, { requestStatus: st, date: day(-20), requestedFrom: "Prime Administradora", dueDate: day(10) });
  }
  { const r = reqOf(reqs1, "PROJ_ELE"); if (r) await setRequirementStatus(admin, r.id, { requestStatus: "UNAVAILABLE", reason: "A construtora não entregou o projeto elétrico original ao condomínio." }); }

  // ---------- 2. Comercial ----------
  const cli2 = await createClient(admin, { personType: "LEGAL_ENTITY", name: "Paulista Corporate Empreendimentos S.A.", tradeName: "Paulista Corporate", document: "19131243000197", email: "facilities@paulistacorporate.example", phone: "(11) 3100-2200", city: "São Paulo", state: "SP", contactName: "Rodrigo Teixeira" });
  const p2 = await createProject(admin, {
    clientId: cli2.id, code: "CORPORATE", name: "Edifício Paulista Corporate", projectType: "COMMERCIAL",
    addressLine: "Avenida Paulista", addressNumber: "2100", district: "Bela Vista", city: "São Paulo", state: "SP", zipCode: "01310-300", latitude: -23.5576, longitude: -46.6622,
    description: "Edifício de escritórios com 14 pavimentos, 2 subsolos de garagem e heliponto.",
    characteristics: { constructionYear: 2011, landAreaM2: 2100, builtAreaM2: 21500, useType: "COMMERCIAL", constructionTypology: "Concreto armado com fachada em pele de vidro" },
  });
  const L2 = await estrutura(p2.id, [{ code: "T1", name: "Torre corporativa", type: "TOWER",
    floors: [["SS2", "2º subsolo", "BASEMENT", -2], ["SS1", "1º subsolo", "BASEMENT", -1], ["T", "Térreo", "GROUND", 0], ...Array.from({ length: 14 }, (_, i) => [`P${i + 1}`, `${i + 1}º pavimento`, "STANDARD", i + 1] as [string, string, string, number]), ["COB", "Cobertura e heliponto", "ROOF", 15]],
    rooms: [["SS2", "BOMBAS", "Sala de bombas e reservatório", "TECHNICAL_AREA"], ["SS1", "SUBEST", "Subestação", "TECHNICAL_AREA"], ["SS1", "GER", "Sala dos geradores", "TECHNICAL_AREA"], ["T", "LOBBY", "Lobby", "CIRCULATION"], ["COB", "CASAMAQ", "Casa de máquinas", "TECHNICAL_AREA"], ["COB", "HELI", "Heliponto", "TECHNICAL_AREA"]] }],
  [["DOCA", "Doca de carga e descarga"], ["CALCADA", "Calçada e acesso"]]);
  const C2 = await componentes(p2.id, L2, [
    ["ELE.QDG", "Quadro geral de baixa tensão", "T1/SUBEST", "QGBT-01", "ABB", "MNS", "2011-07-01"], ["ELE.GER", "Gerador 500 kVA — 1", "T1/GER", "GER-1", "Cummins", "C500", "2011-07-01"], ["ELE.GER", "Gerador 500 kVA — 2", "T1/GER", "GER-2", "Cummins", "C500", "2011-07-01"],
    ["ELE.QD", "Quadro do lobby", "T1/LOBBY", "QD-LOB", "ABB", "SR2", "2011-07-01"], ["ELE.LUM", "Iluminação de emergência — escadas", "T1/T", "LE-ESC", "Aureon", "LED 2x", "2022-03-01"],
    ["HID.BOM", "Bomba de recalque 1", "T1/BOMBAS", "BR-1", "KSB", "Hydrobloc", "2011-06-01"], ["HID.BOM", "Bomba de recalque 2", "T1/BOMBAS", "BR-2", "KSB", "Hydrobloc", "2011-06-01"], ["HID.BOM", "Bomba de incêndio (jockey)", "T1/BOMBAS", "BI-J", "KSB", "Jockey", "2011-06-01"],
    ["HID.RES", "Reservatório de incêndio", "T1/BOMBAS", "RES-INC", null, null, "2011-06-01"], ["INC.ALM", "Central de detecção e alarme", "T1/LOBBY", "CDA-01", "Bosch", "FPA-5000", "2011-08-01"],
    ["INC.EXT", "Extintores — subsolos (conjunto)", "T1/SS1", "EXT-SS", "Kidde", "PQS 6kg", "2025-11-01"], ["INC.HID-INC", "Hidrantes — prumada principal", "T1/T", "HID-PRU", null, null, "2011-06-01"],
    ["ELV.ELEV", "Elevador social 1", "T1/CASAMAQ", "EL-1", "Otis", "Gen2", "2011-08-01"], ["ELV.ELEV", "Elevador social 2", "T1/CASAMAQ", "EL-2", "Otis", "Gen2", "2011-08-01"], ["ELV.ELEV", "Elevador social 3", "T1/CASAMAQ", "EL-3", "Otis", "Gen2", "2011-08-01"], ["ELV.ELEV", "Elevador de carga", "T1/CASAMAQ", "EL-C", "Otis", "Gen2", "2011-08-01"],
    ["SPDA.CAP", "Captores e anel do heliponto", "T1/HELI", "SPDA-01", null, null, "2011-08-01"], ["ENV.FAC", "Pele de vidro — fachada principal", "T1", "FAC-PRINC", "Alcoa", null, "2011-05-01"], ["ENV.IMP", "Impermeabilização do heliponto", "T1/HELI", "IMP-HELI", null, null, "2011-05-01"],
    ["EST.LAJ", "Laje do 2º subsolo", "T1/SS2", "LAJ-SS2", null, null, "2010-01-01"],
  ]);
  await createAssignment(admin, p2.id, { responsible: { name: "Rodrigo Teixeira", email: "rodrigo.teixeira@exemplo.siigp", phone: "(11) 97777-2200" }, role: "FACILITY_MANAGER", startDate: "2020-01-01" });
  for (const a of [
    { category: "MAINTENANCE", source: "DOCUMENT", title: "Contrato de manutenção dos elevadores", description: "Contrato de manutenção preventiva mensal com a fabricante, vigente até o fim do próximo ano.", periodText: "desde 2011" },
    { category: "OTHER", source: "INTERVIEW", title: "Desligamento do gerador em teste", description: "O gerador 2 desligou durante o teste mensal de carga; a empresa de manutenção trocou o sensor de temperatura.", informantName: "Rodrigo Teixeira", informantRole: "Gerente de facilities" },
  ]) await createAnamnesis(admin, p2.id, a);
  await applyDefaultChecklist(admin, p2.id);

  // ---------- 3. Escola ----------
  const cli3 = await createClient(admin, { personType: "LEGAL_ENTITY", name: "Associação Educacional Horizonte", tradeName: "Colégio Horizonte", document: "33683111000107", email: "manutencao@colegiohorizonte.example", city: "Campinas", state: "SP", contactName: "Sônia Ribeiro" });
  const p3 = await createProject(admin, {
    clientId: cli3.id, code: "HORIZONTE", name: "Colégio Horizonte — Campus Taquaral", projectType: "EDUCATIONAL",
    addressLine: "Rua Dr. Antônio Castro Prado", addressNumber: "1200", district: "Taquaral", city: "Campinas", state: "SP", zipCode: "13076-000", latitude: -22.8705, longitude: -47.0505,
    description: "Escola com dois blocos de salas, ginásio coberto e refeitório.", characteristics: { constructionYear: 1998, builtAreaM2: 7800, useType: "EDUCATIONAL" },
  });
  const L3 = await estrutura(p3.id, [
    { code: "BA", name: "Bloco A — Ensino Fundamental", type: "BLOCK", floors: [["T", "Térreo", "GROUND", 0], ["P1", "1º pavimento", "STANDARD", 1], ["COB", "Cobertura", "ROOF", 2]], rooms: [["T", "SEC", "Secretaria", "ROOM"], ["T", "COZ", "Cozinha do refeitório", "ROOM"], ["P1", "LAB", "Laboratório de ciências", "ROOM"]] },
    { code: "BB", name: "Bloco B — Ensino Médio", type: "BLOCK", floors: [["T", "Térreo", "GROUND", 0], ["P1", "1º pavimento", "STANDARD", 1], ["P2", "2º pavimento", "STANDARD", 2], ["COB", "Cobertura", "ROOF", 3]] },
    { code: "GIN", name: "Ginásio", type: "AUXILIARY", floors: [["T", "Quadra", "GROUND", 0]] },
  ], [["PATIO", "Pátio central"], ["ESTAC", "Estacionamento"]]);
  const C3 = await componentes(p3.id, L3, [
    ["ELE.QDG", "Quadro geral", "BA/T", "QG-01", "Cemar", null, "1998-02-01"], ["ELE.QD", "Quadro do Bloco B", "BB/T", "QD-BB", "Cemar", null, "2005-02-01"], ["ELE.QD", "Quadro da cozinha", "BA/COZ", "QD-COZ", "Siemens", null, "2014-07-01"],
    ["HID.RES", "Caixa d'água do Bloco A", "BA/COB", "CX-A", "Fortlev", "10.000 L", "2010-01-01"], ["HID.BOM", "Bomba de recalque", "BA/T", "BR-01", "Schneider", null, "2016-01-01"],
    ["INC.EXT", "Extintores do Bloco A (conjunto)", "BA/T", "EXT-BA", "Kidde", "PQS 4kg", "2025-03-01"], ["INC.EXT", "Extintores do Bloco B (conjunto)", "BB/T", "EXT-BB", "Kidde", "PQS 4kg", "2025-03-01"], ["INC.EXT", "Extintor CO2 — cozinha", "BA/COZ", "EXT-COZ", "Kidde", "CO2 6kg", "2025-03-01"],
    ["ENV.COB", "Cobertura metálica do ginásio", "GIN/T", "COB-GIN", null, null, "1998-02-01"], ["ENV.COB", "Telhado do Bloco B", "BB/COB", "COB-BB", null, null, "2005-02-01"], ["ENV.FAC", "Fachadas do Bloco A", "BA", "FAC-BA", null, null, "1998-02-01"],
    ["EST.VIG", "Vigas do ginásio", "GIN/T", "VIG-GIN", null, null, "1998-02-01"], ["SPDA.CAP", "Para-raios do ginásio", "GIN/T", "SPDA-GIN", null, null, "1998-02-01"],
  ]);
  await createAssignment(admin, p3.id, { responsible: { name: "Sônia Ribeiro", email: "sonia.ribeiro@exemplo.siigp" }, role: "FACILITY_MANAGER", startDate: "2015-02-01" });
  await createAnamnesis(admin, p3.id, { category: "OTHER", source: "INTERVIEW", title: "Goteiras no ginásio em dias de chuva", description: "As aulas de educação física são transferidas para o pátio em dias de chuva forte por causa de goteiras na quadra.", informantName: "Sônia Ribeiro", informantRole: "Coordenadora de manutenção" });

  const cliUser1 = await usr.adminCreateUser(admin, { name: "Helena Martins (síndica)", email: "helena.martins@exemplo.siigp", password: SENHA, profile: "CLIENT", projectIds: [p1.id] });
  const cliUser2 = await usr.adminCreateUser(admin, { name: "Rodrigo Teixeira (facilities)", email: "rodrigo.teixeira@exemplo.siigp", password: SENHA, profile: "CLIENT", projectIds: [p2.id] });
  const CL1 = await ctxOf(cliUser1.id);

  // ═════════ Campanhas e campo ═════════
  type OccDef = {
    comp: string; title: string; description: string; manif: string; detail?: string; extent?: [number, string]; intensity?: string; distribution?: string;
    nature: string; cause?: [string, string, string]; risks: [string, string, string]; riskText?: string; effects?: string; prio?: [string, number, boolean?, string?];
    meas?: [string, number, string, string]; diag?: "APPROVED" | "IN_REVIEW" | "DRAFT"; diagText?: string; rec?: [string, string, string, number?]; prevKey?: string; evolution?: string; key?: string;
  };
  const occIds: Record<string, string> = {};
  async function campanha(pid: string, C: Record<string, string>, opts: { title: string; start: number; end: number; systems: string[]; status: "COMPLETED" | "IN_PROGRESS"; leadCtx: Ctx; skip?: Record<string, ["INACCESSIBLE" | "NOT_APPLICABLE" | "PENDING", string?]>; occs: OccDef[]; cond?: Record<string, string> }) {
    const c = await createCampaign(admin, pid, { title: opts.title, scopeDescription: "Inspeção predial visual dos sistemas selecionados, conforme ABNT NBR 16747.", plannedStart: day(opts.start), plannedEnd: day(opts.end),
      members: [{ userId: eng.id, role: "LEAD" }, { userId: insUser.id, role: "INSPECTOR" }], scopeAreas: [], scopeSystemIds: opts.systems.map((s) => sys[s]) });
    await generateRoute(admin, c.id);
    await setCampaignStatus(admin, c.id, { action: "start" });
    const pkg = await campaignPackage(opts.leadCtx, c.id);
    const rec = (compId: string) => pkg.records.find((r) => r.componentId === compId)!;
    const ops: unknown[] = [];
    const op = (kind: string, id: string, changes: Record<string, unknown>, base: Record<string, unknown> | null = null, extra: Record<string, unknown> = {}) => ops.push({ opId: uid(), kind, at: at(opts.start + 1), id, base, changes, ...extra });
    op("env.set", uid(), { observedAt: at(opts.start, 9), weather: "CLEAR", temperatureC: 24, humidityPct: 62, recentRain: false, notes: "Céu aberto, sem chuva nas 48 h anteriores." });
    const byComp = new Set(opts.occs.map((o) => C[o.comp]));
    for (const r of pkg.records) {
      const tag = Object.keys(C).find((k) => C[k] === r.componentId)!;
      const s = opts.skip?.[tag];
      if (s?.[0] === "PENDING") continue;
      if (s) { op("record.set", r.id, s[0] === "INACCESSIBLE" ? { coverage: "INACCESSIBLE", coverageJustification: s[1] } : { coverage: "NOT_APPLICABLE", coverageJustification: s[1] }, r.fields); continue; }
      op("record.set", r.id, { coverage: "COMPLETE", condition: opts.cond?.[tag] ?? (byComp.has(r.componentId) ? "POOR" : "GOOD") }, r.fields);
    }
    const created: { id: string; def: OccDef; recordId: string }[] = [];
    for (const o of opts.occs) {
      const id = uid(); const r = rec(C[o.comp]);
      op("occurrence.set", id, { title: o.title, description: o.description, manifestationId: man[o.manif], locationDetail: o.detail ?? null, ...(o.extent ? { extentValue: o.extent[0], extentUnit: o.extent[1] } : {}), intensity: o.intensity ?? "MODERATE", distribution: o.distribution ?? "LOCALIZED" }, null, { recordId: r.id });
      const meas = o.meas ?? (o.diag ? ["Extensão afetada", o.extent?.[0] ?? 1, o.extent?.[1] ?? "un", "Trena e contagem visual"] as [string, number, string, string] : null);
      if (meas) op("measurement.set", uid(), { quantity: meas[0], value: meas[1], unit: meas[2], method: meas[3], locationDetail: o.detail ?? "No próprio componente", measuredAt: at(opts.start + 1, 11), occurrenceId: id }, null, { recordId: r.id });
      created.push({ id, def: o, recordId: r.id });
    }
    const res = await syncOps(opts.leadCtx, c.id, { ops: ops as never });
    const bad = res.results.filter((x: { result: string }) => x.result !== "APPLIED");
    if (bad.length) throw new Error(`sync: ${JSON.stringify(bad.slice(0, 3))}`);
    for (const { id, def: o } of created) {
      if (o.key) occIds[o.key] = id;
      await occ.updateOccurrenceAnalysis(E, id, {
        irregularityTypeId: await opt("IRREGULARITY_TYPE", o.nature),
        ...(o.cause ? { causeStatus: o.cause[0], causeDescription: o.cause[1], causeBasis: o.cause[2] } : {}),
        observedEffects: o.effects ?? null, riskSafety: o.risks[0], riskHabitability: o.risks[1], riskFunctionality: o.risks[2], riskDescription: o.riskText ?? null,
        ...(o.prevKey ? { previousOccurrenceId: occIds[o.prevKey], evolution: o.evolution ?? "STABLE", evolutionEvidence: "Comparação com o registro da inspeção anterior." } : {}),
      });
      if (o.prio) {
        const [lvl, deadline, imm, measures] = o.prio;
        const a = await pri.createAssessment(E, id, { priority: lvl, criterionId: critOf(lvl), justification: `Classificada como ${lvl} pelo risco à ${o.risks[0] === "HIGH" ? "segurança" : "funcionalidade"} e pela evolução observada.`, treatmentDeadline: day(opts.start + deadline), immediateRisk: !!imm, immediateMeasures: imm ? measures : null });
        await pri.validateAssessment(R, a.id);
        if (imm) await pri.addSafetyCommunication(E, id, { communicatedAt: at(opts.start + 1, 15), communicatedTo: "Síndico / gestor do empreendimento", channel: "Telefone e e-mail", message: `Risco imediato: ${o.title}.`, measuresTaken: measures ?? "Área isolada." });
      }
      if (o.rec) await occ.createRecommendation(E, id, { kind: o.rec[0], title: o.rec[1], description: o.rec[2], ...(o.rec[3] ? { suggestedDeadline: day(opts.start + o.rec[3]) } : {}) });
      if (o.diag) {
        const d = await occ.createDiagnosis(E, id, { outcome: "CONCLUSIVE", conclusion: o.diagText ?? `${o.title}: ${o.cause?.[1] ?? "origem confirmada na vistoria"}.`, basis: "Vistoria visual, medições no local e histórico do empreendimento." });
        if (o.diag !== "DRAFT") await occ.submitDiagnosis(E, d.id);
        if (o.diag === "APPROVED") await occ.reviewDiagnosis(R, d.id, { decision: "APPROVED", comments: "De acordo com as evidências registradas." });
      }
    }
    if (opts.status === "COMPLETED") await setCampaignStatus(admin, c.id, { action: "complete" });
    return c;
  }

  const SYS1 = ["ELE", "HID", "INC", "ELV", "SPDA", "ENV", "EST"];
  // Inspeção anterior (concluída) do residencial
  const c1a = await campanha(p1.id, C1, { title: "Inspeção predial 2025", start: -380, end: -370, systems: SYS1, status: "COMPLETED", leadCtx: E, occs: [
    { key: "fac25", comp: "FAC-AN", title: "Destacamento de pastilhas na fachada norte", description: "Área com pastilhas soltas entre o 6º e o 8º pavimento, com som cavo à percussão.", manif: "DESTAC", detail: "Entre o 6º e o 8º pavimento", extent: [12, "m²"], intensity: "HIGH", nature: "ANOMALIA_ENDOGENA", cause: ["HYPOTHESIS", "Perda de aderência da argamassa colante", "Som cavo e juntas sem rejunte"], risks: ["HIGH", "LOW", "LOW"], riskText: "Queda de pastilhas sobre a calçada lateral.", prio: ["P1", 30, true, "Calçada lateral isolada com tapume."], rec: ["CORRECTIVE", "Recuperar o revestimento da fachada norte", "Remover as pastilhas soltas, recompor o emboço e reassentar com argamassa adequada.", 90], diag: "APPROVED" },
    { key: "inf25", comp: "IMP-PISC", title: "Infiltração no teto do salão de festas", description: "Manchas de umidade e eflorescência no teto do salão, sob a piscina.", manif: "INFILTR", detail: "Teto do salão de festas", extent: [6, "m²"], nature: "FALHA_USO_OPERACAO_MANUTENCAO", cause: ["HYPOTHESIS", "Falha da impermeabilização da laje da piscina", "Manchas logo abaixo da borda da piscina"], risks: ["LOW", "MEDIUM", "MEDIUM"], prio: ["P2", 120], meas: ["Umidade superficial", 38, "%", "Medidor de contato"], rec: ["CORRECTIVE", "Refazer a impermeabilização da piscina", "Remover o revestimento e executar nova impermeabilização com manta asfáltica.", 180], diag: "APPROVED" },
    { comp: "EXT-GAR-01", title: "Extintor da garagem com carga vencida", description: "Etiqueta de recarga vencida havia dois meses.", manif: "DESGASTE", nature: "FALHA_USO_OPERACAO_MANUTENCAO", risks: ["MEDIUM", "NONE", "MEDIUM"], prio: ["P2", 15], rec: ["CORRECTIVE", "Recarregar o extintor", "Enviar para recarga e instalar reserva durante o período.", 15] },
  ] });
  // Inspeção atual (em andamento) do residencial
  const c1b = await campanha(p1.id, C1, { title: "Inspeção predial 2026", start: -12, end: 5, systems: SYS1, status: "IN_PROGRESS", leadCtx: E,
    skip: { "EL-B2": ["INACCESSIBLE", "Casa de máquinas da Torre B trancada; chave com a empresa de elevadores."], "IMP-PISC": ["PENDING"], "LE-TB": ["PENDING"] },
    occs: [
      { key: "fac26", prevKey: "fac25", evolution: "PROGRESSING", comp: "FAC-AN", title: "Destacamento de pastilhas na fachada norte (ampliado)", description: "A área com pastilhas soltas aumentou e já alcança o 5º pavimento; a recuperação recomendada em 2025 não foi feita.", manif: "DESTAC", detail: "Do 5º ao 8º pavimento", extent: [19, "m²"], intensity: "HIGH", nature: "ANOMALIA_ENDOGENA", cause: ["HYPOTHESIS", "Perda de aderência da argamassa colante", "Ensaio de percussão em toda a área e evolução desde 2025"], risks: ["HIGH", "LOW", "LOW"], riskText: "Queda de pastilhas sobre a calçada e o acesso de pedestres.", effects: "Pastilhas soltas e trechos já sem revestimento.", prio: ["P1", 20, true, "Tapume ampliado e acesso lateral fechado."], rec: ["CORRECTIVE", "Recuperação emergencial da fachada norte", "Contratar empresa especializada com ART para remover, recompor e reassentar o revestimento.", 60], diag: "APPROVED", diagText: "Destacamento por perda de aderência da argamassa colante, agravado pela falta de manutenção das juntas." },
      { key: "qg26", comp: "QGBT-A", title: "Aquecimento em conexão do quadro geral", description: "Termografia indicou ponto quente no barramento do disjuntor geral.", manif: "DESGASTE", detail: "Barramento do disjuntor geral", nature: "FALHA_USO_OPERACAO_MANUTENCAO", cause: ["HYPOTHESIS", "Conexão frouxa no barramento", "Termografia e inspeção visual"], risks: ["HIGH", "NONE", "HIGH"], prio: ["P1", 7, true, "Carga reduzida e eletricista acionado."], meas: ["Temperatura", 86, "°C", "Câmera termográfica"], rec: ["CORRECTIVE", "Reapertar e substituir conexões do barramento", "Desligamento programado, reaperto com torque adequado e troca dos terminais danificados.", 7], diag: "APPROVED" },
      { comp: "QD-TA-T", title: "Corrosão na porta do quadro do hall", description: "Dobradiças e fecho com corrosão; a porta não fecha completamente.", manif: "CORROSAO", nature: "FALHA_USO_OPERACAO_MANUTENCAO", cause: ["HYPOTHESIS", "Umidade do hall e falta de pintura de proteção", "Corrosão concentrada nas partes metálicas expostas"], risks: ["MEDIUM", "NONE", "LOW"], prio: ["P2", 60], rec: ["CORRECTIVE", "Trocar dobradiças e fecho do quadro", "Substituir as peças e repintar a porta com tinta anticorrosiva.", 60], diag: "IN_REVIEW" },
      { comp: "BR-02", title: "Vazamento no selo mecânico da bomba 2", description: "Gotejamento contínuo no selo mecânico e mancha de óxido na base.", manif: "VAZAMENTO", nature: "ANOMALIA_FUNCIONAL", cause: ["HYPOTHESIS", "Desgaste do selo mecânico", "Gotejamento e tempo de uso"], risks: ["NONE", "LOW", "MEDIUM"], prio: ["P2", 45], meas: ["Vazamento", 0.4, "L/h", "Medição com recipiente graduado"], rec: ["CORRECTIVE", "Trocar o selo mecânico da bomba 2", "Substituir o selo mecânico e revisar o alinhamento do conjunto.", 45], diag: "DRAFT" },
      { comp: "PIL-GAR", title: "Fissuras e armadura exposta em pilar da garagem", description: "Fissura vertical com desplacamento do cobrimento e armadura corroída aparente.", manif: "CORROSAO", detail: "Pilar P12, face voltada à rampa", extent: [0.6, "m"], intensity: "HIGH", nature: "ANOMALIA_ENDOGENA", cause: ["HYPOTHESIS", "Carbonatação do concreto e cobrimento insuficiente", "Armadura exposta e idade da estrutura"], risks: ["MEDIUM", "LOW", "LOW"], prio: ["P2", 90], meas: ["Abertura de fissura", 1.2, "mm", "Fissurômetro"], rec: ["CORRECTIVE", "Recuperação estrutural do pilar P12", "Tratamento da armadura e recomposição do cobrimento com argamassa estrutural, com projeto e ART.", 90] },
      { comp: "EXT-TA-01", title: "Sinalização do extintor do hall obstruída", description: "Vaso decorativo à frente do extintor e placa de sinalização caída.", manif: "DESGASTE", nature: "FALHA_USO_OPERACAO_MANUTENCAO", risks: ["LOW", "NONE", "LOW"], prio: ["P3", 30], rec: ["CORRECTIVE", "Desobstruir e recolocar a sinalização", "Retirar o vaso e fixar a placa conforme a norma do Corpo de Bombeiros.", 15] },
      { comp: "COB-A", title: "Telhas quebradas na cobertura da Torre A", description: "Três telhas de fibrocimento quebradas sobre o barrilete.", manif: "DESGASTE", nature: "ANOMALIA_EXOGENA", risks: ["LOW", "MEDIUM", "LOW"], prio: ["P3", 120], rec: ["PREVENTIVE", "Substituir as telhas quebradas", "Trocar as telhas e revisar a fixação de toda a cobertura.", 120] },
      { comp: "EL-A1", title: "Desnivelamento na parada do térreo", description: "O elevador social para cerca de 2 cm abaixo do piso no térreo.", manif: "DESGASTE", nature: "ANOMALIA_FUNCIONAL", risks: ["MEDIUM", "LOW", "MEDIUM"], prio: ["P2", 30], rec: ["CORRECTIVE", "Ajustar o nivelamento do elevador", "Acionar a empresa de manutenção para regular o nivelamento das paradas.", 30] },
    ] });
  // Comercial: uma inspeção concluída
  const c2 = await campanha(p2.id, C2, { title: "Inspeção predial 2026", start: -45, end: -38, systems: ["ELE", "HID", "INC", "ELV", "SPDA", "ENV", "EST"], status: "COMPLETED", leadCtx: E,
    skip: { "SPDA-01": ["INACCESSIBLE", "Heliponto interditado para manutenção da sinalização no dia da vistoria."] }, occs: [
      { key: "ger2", comp: "GER-2", title: "Vazamento de óleo no gerador 2", description: "Óleo acumulado na bacia de contenção e mancha no cárter.", manif: "VAZAMENTO", nature: "ANOMALIA_FUNCIONAL", cause: ["HYPOTHESIS", "Junta do cárter danificada", "Inspeção visual com o motor desligado"], risks: ["MEDIUM", "NONE", "HIGH"], prio: ["P1", 10], rec: ["CORRECTIVE", "Trocar a junta do cárter do gerador 2", "Substituir a junta, limpar a bacia de contenção e fazer teste de carga.", 10], diag: "APPROVED" },
      { comp: "FAC-PRINC", title: "Selante deteriorado na pele de vidro", description: "Selante estrutural ressecado e com descolamento em módulos do 9º ao 11º pavimento.", manif: "DESGASTE", detail: "Fachada principal, 9º a 11º pavimento", extent: [14, "m"], nature: "FALHA_USO_OPERACAO_MANUTENCAO", cause: ["HYPOTHESIS", "Envelhecimento do selante pela exposição ao sol", "Ressecamento uniforme nos módulos da face oeste"], risks: ["MEDIUM", "MEDIUM", "LOW"], prio: ["P2", 90], rec: ["PREVENTIVE", "Substituir o selante dos módulos afetados", "Remover o selante antigo e aplicar selante estrutural compatível, com acesso por balancim.", 90], diag: "APPROVED" },
      { comp: "IMP-HELI", title: "Bolhas na impermeabilização do heliponto", description: "Bolhas e fissuras na manta, próximas ao ralo central.", manif: "INFILTR", nature: "ANOMALIA_ENDOGENA", risks: ["LOW", "LOW", "MEDIUM"], prio: ["P3", 180], rec: ["PREVENTIVE", "Recuperar a impermeabilização do heliponto", "Reparar a manta com sobreposição e revisar o caimento para o ralo.", 180] },
      { comp: "EL-C", title: "Ruído anormal no elevador de carga", description: "Ruído metálico durante a frenagem.", manif: "DESGASTE", nature: "ANOMALIA_FUNCIONAL", risks: ["MEDIUM", "NONE", "MEDIUM"], prio: ["P2", 30], rec: ["CORRECTIVE", "Revisar o freio do elevador de carga", "Solicitar à empresa de manutenção a revisão das lonas e do freio.", 30] },
    ] });
  // Escola: inspeção em andamento
  await campanha(p3.id, C3, { title: "Inspeção predial 2026", start: -5, end: 10, systems: ["ELE", "HID", "INC", "ENV", "EST", "SPDA"], status: "IN_PROGRESS", leadCtx: I,
    skip: { "SPDA-GIN": ["PENDING"], "VIG-GIN": ["PENDING"], "FAC-BA": ["PENDING"] }, occs: [
      { comp: "COB-GIN", title: "Goteiras na cobertura do ginásio", description: "Telhas metálicas com furos de corrosão e parafusos sem vedação.", manif: "CORROSAO", extent: [40, "m²"], nature: "FALHA_USO_OPERACAO_MANUTENCAO", risks: ["LOW", "MEDIUM", "HIGH"], prio: ["P2", 60] },
      { comp: "QD-COZ", title: "Quadro da cozinha sem identificação dos circuitos", description: "Circuitos sem etiqueta e tampa de proteção ausente.", manif: "DESGASTE", nature: "FALHA_USO_OPERACAO_MANUTENCAO", risks: ["MEDIUM", "NONE", "LOW"] },
      { comp: "CX-A", title: "Tampa da caixa d'água mal vedada", description: "Tampa deslocada, permitindo entrada de folhas e insetos.", manif: "DESGASTE", nature: "FALHA_USO_OPERACAO_MANUTENCAO", risks: ["NONE", "HIGH", "LOW"], riskText: "Contaminação da água de consumo." },
    ] });

  // ═════════ Plano de ação ═════════
  const recsOf = async (ids: string[]) => (await db.technicalRecommendation.findMany({ where: { occurrenceId: { in: ids }, status: "ACTIVE" } }));
  const p1Occ = (await db.fieldOccurrence.findMany({ where: { record: { campaignId: c1b.id } }, select: { id: true, title: true } }));
  const plan1 = await act.createPlan(E, p1.id, { title: "Plano de ação — Inspeção 2026", campaignId: c1b.id, recommendationIds: (await recsOf(p1Occ.map((o) => o.id))).map((r) => r.id), defaultResponsibleId: resp.adm, defaultDueDate: day(60) });
  const acts1 = await act.listActions(admin, p1.id, {});
  const actBy = (frag: string) => acts1.find((a) => a.title.includes(frag) || a.occurrence.title.includes(frag))!;
  await act.updateAction(E, actBy("quadro geral").id, { title: actBy("quadro geral").title, justification: "Risco de incêndio no quadro geral.", responsibleId: resp.ele, dueDate: day(-2), changeReason: "Prazo de 7 dias definido pela prioridade 1; eletricista designado." });
  await act.setActionStatus(E, actBy("quadro geral").id, { status: "IN_PROGRESS" });
  const fac = actBy("fachada norte");
  await act.updateAction(E, fac.id, { title: fac.title, justification: "Risco de queda de pastilhas sobre pedestres.", responsibleId: resp.fac, dueDate: day(45), changeReason: "Responsável técnico definido após a cotação." });
  await act.setActionStatus(E, fac.id, { status: "BLOCKED", reason: "Aguardando aprovação do orçamento em assembleia extraordinária." });
  const ext = actBy("sinalização");
  await act.setActionStatus(E, ext.id, { status: "IN_PROGRESS" });
  await act.addEvidence(E, ext.id, "Vaso retirado e placa refixada a 1,80 m do piso, conforme instrução técnica.", null);
  await act.requestValidation(E, ext.id);
  await act.reviewAction(R, ext.id, { decision: "APPROVE", note: "Conferido na visita de acompanhamento." });
  await act.setActionStatus(E, ext.id, { status: "DONE", reason: "Serviço conferido." });
  const elev = actBy("nivelamento");
  await act.updateAction(E, elev.id, { title: elev.title, justification: "Risco de tropeço na saída do elevador.", responsibleId: resp.elv, dueDate: day(-5), changeReason: "Serviço incluído na visita mensal da empresa de elevadores." });
  const plan2 = await act.createPlan(E, p2.id, { title: "Plano de ação — Inspeção 2026", campaignId: c2.id, recommendationIds: (await recsOf((await db.fieldOccurrence.findMany({ where: { record: { campaignId: c2.id } } })).map((o) => o.id))).map((r) => r.id), defaultResponsibleId: resp.ele, defaultDueDate: day(30) });
  const acts2 = await act.listActions(admin, p2.id, {});
  const ger = acts2.find((a) => a.title.toLowerCase().includes("junta"))!;
  await act.setActionStatus(E, ger.id, { status: "IN_PROGRESS" });
  await act.addEvidence(E, ger.id, "Junta do cárter trocada pela Eletro Paulista; ordem de serviço 4471.", null);
  await act.addEvidence(E, ger.id, "Teste de carga de 2 horas sem vazamento.", null);
  await act.requestValidation(E, ger.id);
  await act.reviewAction(R, ger.id, { decision: "APPROVE", note: "Bacia de contenção limpa e seca na revisita." });
  await act.setActionStatus(E, ger.id, { status: "DONE", reason: "Concluída e validada." });
  void plan1; void plan2;

  // ═════════ Manutenção ═════════
  const mp = await mnt.createMaintenancePlan(E, p1.id, { title: "Plano de manutenção 2027 — Jardim das Acácias", startDate: day(-90), horizonMonths: 12 });
  const ativ = async (target: Record<string, unknown>, title: string, type: string, unit: string, val: number, first: number, r: string, cost: number, procedure: string) =>
    mnt.createActivity(E, mp.id, { ...target, title, maintenanceType: type, frequencyUnit: unit, frequencyValue: val, firstDueDate: day(first), periodicityBasis: "ABNT NBR 5674 e manual do fabricante", procedure, verification: "Relatório do serviço assinado pelo responsável.", responsibleId: resp[r], documentIds: [], normSectionIds: [], estimatedCost: cost, costBasis: "Contratos vigentes" });
  const a1 = await ativ({ target: "COMPONENT", componentId: C1["BR-01"] }, "Inspeção e lubrificação das bombas de recalque", "PREVENTIVE", "MONTHS", 1, -85, "hid", 180, "Verificar ruído, vibração e vazamentos; lubrificar mancais.");
  const a2 = await ativ({ target: "SYSTEM", systemId: sys.HID }, "Limpeza e desinfecção dos reservatórios", "ROUTINE", "MONTHS", 6, -80, "hid", 1600, "Esvaziar, limpar, desinfetar e coletar amostra para análise.");
  const a3 = await ativ({ target: "COMPONENT", componentId: C1["GER-01"] }, "Teste do gerador com carga", "PREVENTIVE", "MONTHS", 1, -88, "ele", 350, "Partida, teste com carga por 30 min e verificação de óleo e combustível.");
  await ativ({ target: "SYSTEM", systemId: sys.INC }, "Inspeção e recarga dos extintores", "PREVENTIVE", "YEARS", 1, 40, "inc", 1200, "Verificar lacres, pressão e validade; recarregar os vencidos.");
  await ativ({ target: "SYSTEM", systemId: sys.SPDA }, "Medição ôhmica do SPDA", "PREVENTIVE", "YEARS", 1, 120, "ele", 2400, "Inspeção visual e medição de continuidade e resistência de aterramento.");
  await ativ({ target: "SYSTEM", systemId: sys.ELV }, "Manutenção preventiva dos elevadores", "PREVENTIVE", "MONTHS", 1, -90, "elv", 2800, "Conforme contrato com a fabricante.");
  await mnt.recordExecution(E, a1.id, { dueDate: day(-85), executedOn: day(-84), executedBy: "HidroServ — técnico João", notes: "Mancal da bomba 2 ruidoso, lubrificado.", actualCost: 180 });
  await mnt.recordExecution(E, a1.id, { dueDate: day(-55), executedOn: day(-53), executedBy: "HidroServ — técnico João", actualCost: 180 });
  await mnt.recordExecution(E, a2.id, { dueDate: day(-80), executedOn: day(-78), executedBy: "HidroServ", notes: "Laudo de potabilidade aprovado.", actualCost: 1550 });
  await mnt.recordExecution(E, a3.id, { dueDate: day(-88), executedOn: day(-88), executedBy: "Eletro Paulista", actualCost: 350 });
  await mnt.recordExecution(E, a3.id, { dueDate: day(-58), executedOn: day(-57), executedBy: "Eletro Paulista", notes: "Bateria de partida substituída.", actualCost: 690 });
  await mnt.publishRevision(E, mp.id, { source: "INITIAL", reason: "Primeira versão do plano, aprovada pelo conselho." });

  // ═════════ Reforma (fachada) ═════════
  const recFac = (await db.technicalRecommendation.findFirstOrThrow({ where: { occurrenceId: occIds.fac26 } })).id;
  const rf = await ren.createRenovation(E, p1.id, { title: "Recuperação do revestimento da fachada norte", need: "Destacamento de pastilhas com risco de queda, ampliado desde 2025.", recommendationIds: [recFac] });
  await ren.addRenovationResponsible(E, rf.id, { responsibleId: resp.fac, role: "DESIGNER", documentKind: "ART", documentNumber: "2620260012345" });
  const pa = await ren.saveProposal(E, rf.id, null, { supplier: "Fachadas Brasil Engenharia", technicalSummary: "Andaime fachadeiro, equipe de 4, garantia de 5 anos.", technicalScore: 9, price: 186000, durationDays: 60, warrantyMonths: 60, validUntil: day(40) });
  await ren.saveProposal(E, rf.id, null, { supplier: "Reforma Já Serviços", technicalSummary: "Balancim, equipe de 2.", technicalScore: 6, price: 142000, durationDays: 95, warrantyMonths: 24, validUntil: day(25) });
  await ren.selectProposal(E, pa.id, { selectionReason: "Melhor solução técnica, menor prazo e garantia maior." });
  const s1 = await ren.saveStage(E, rf.id, null, { name: "Montagem do andaime e proteção", plannedStart: day(20), plannedEnd: day(27), weight: 1 });
  const s2 = await ren.saveStage(E, rf.id, null, { name: "Remoção e recomposição do revestimento", plannedStart: day(28), plannedEnd: day(70), weight: 4, sortOrder: 1 });
  await ren.saveStage(E, rf.id, null, { name: "Rejuntamento, limpeza e desmontagem", plannedStart: day(71), plannedEnd: day(80), weight: 1, sortOrder: 2 });
  await ren.saveBudgetItem(E, rf.id, null, { description: "Andaime e proteção", stageId: s1.id, estimatedCost: 24000, contractedCost: 22500 });
  await ren.saveBudgetItem(E, rf.id, null, { description: "Mão de obra e materiais do revestimento", stageId: s2.id, estimatedCost: 150000, contractedCost: 163500 });

  // ═════════ Não conformidade documental ═════════
  const reqs2 = (await listRequirements(admin, p2.id)).items;
  await occ.createNonConformity(E, p1.id, { requirementId: reqOf(reqs1, "CERT_BOMBEIROS")?.id ?? null, title: "AVCB vencido", description: "O Auto de Vistoria do Corpo de Bombeiros apresentado venceu há 3 meses.", normReference: "Decreto Estadual de segurança contra incêndio" });
  await occ.createNonConformity(E, p2.id, { requirementId: reqOf(reqs2, "LAUDO_SPDA")?.id ?? null, title: "Laudo de SPDA não apresentado", description: "A administração não apresentou o último laudo de medição do SPDA.", normReference: "ABNT NBR 5419" });

  // ═════════ Laudo da inspeção 2025 (emitido) ═════════
  const tpl = (await rep.listReportTemplates(admin))[0];
  const lau = await rep.createReport(E, p1.id, { campaignId: c1a.id, title: "Laudo de inspeção predial 2025 — Jardim das Acácias" });
  const occ25 = (await db.fieldOccurrence.findMany({ where: { record: { campaignId: c1a.id } }, select: { id: true } })).map((o) => o.id);
  await rep.updateRevision(E, lau.revisionId, { templateId: tpl.id, buildingDescription: "Duas torres residenciais de 10 pavimentos sobre subsolo comum, construídas em 2006.", methodology: "Inspeção visual sensorial, com medições pontuais, conforme ABNT NBR 16747.",
    procedures: "Vistoria das áreas comuns, sistemas prediais e fachadas, com registro fotográfico e medições.", conclusion: "Edificação em estado regular, com uma situação de risco imediato na fachada norte que exige recuperação.", limitations: "Unidades privativas não vistoriadas.",
    technicalLeadId: eng.id, responsibilityKind: "ART", responsibilityNumber: "2620250098765", occurrenceIds: occ25, photoIds: [], anamnesisIds: [], evaluationIds: [] });
  await rep.issueRevision(E, lau.revisionId);

  // ═════════ Portal do cliente: publicações, solicitação e mensagens ═════════
  const publish = async (entityType: string, entityId: string) => { const p = await usr.requestPublication(E, { entityType, entityId }); await usr.decidePublication(R, p.id, "approve", {}); };
  for (const o of p1Occ.filter((o) => /fachada|quadro geral|pilar|nivelamento|sinalização/i.test(o.title))) await publish("OCCURRENCE", o.id);
  for (const a of (await act.listActions(admin, p1.id, {})).filter((a) => /fachada|barramento|sinalização|nivelamento/i.test(a.title))) await publish("ACTION", a.id);
  await publish("REPORT_REVISION", lau.revisionId);
  const sol = await portal.createRequest(CL1, p1.id, { title: "Infiltração na garagem após a chuva", description: "Depois da chuva de ontem apareceu uma poça junto à vaga 32 e mancha no teto.", locationText: "Subsolo, perto da vaga 32" }, null);
  await portal.triageRequest(E, sol.id, { decision: "ACCEPTED", note: "Vamos verificar na próxima visita desta semana e registrar na inspeção em andamento." });
  await portal.addComment(CL1, { entityType: "OCCURRENCE", entityId: occIds.fac26, body: "Precisamos do orçamento da fachada para a assembleia do dia 20. É possível?" });
  await portal.addComment(E, { entityType: "OCCURRENCE", entityId: occIds.fac26, body: "Sim. As duas propostas já estão no sistema; enviaremos o comparativo até sexta." });
  await portal.addComment(CL1, { entityType: "PROJECT", entityId: p1.id, body: "Obrigada pelo relatório. O conselho vai analisar as prioridades." });
  await portal.createRequest(await ctxOf(cliUser2.id), p2.id, { title: "Ar quente na sala do 7º andar", description: "Inquilino relata temperatura alta à tarde.", locationText: "7º pavimento, conjunto 72" }, null);

  // ═════════ Tarefas ═════════
  await usr.createTask(admin, { projectId: p1.id, campaignId: c1b.id, assigneeId: insUser.id, kind: "INSPECTION", title: "Vistoriar os itens pendentes da Torre B", description: "Luminárias de emergência e impermeabilização da piscina.", dueDate: day(3) });
  await usr.createTask(admin, { projectId: p1.id, assigneeId: rev.id, kind: "REVIEW", title: "Revisar o diagnóstico do quadro do hall", dueDate: day(5) });
  await usr.createTask(admin, { projectId: p3.id, assigneeId: eng.id, kind: "ANALYSIS", title: "Analisar as ocorrências do ginásio", dueDate: day(10) });

  fs.writeFileSync(process.argv[2] ?? "scripts/exemplo/captura.json", JSON.stringify({ org, admin: admin.userId, password: SENHA, statements: captured }));
  console.log(`Capturados ${captured.length} comandos.`);
  await db.$disconnect();
}
main().catch((e) => { console.error(e); process.exit(1); });
