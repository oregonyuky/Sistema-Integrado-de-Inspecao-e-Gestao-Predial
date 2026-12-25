import { z } from "zod";
import {
  AreaClass,
  CatalogItemKind,
  ClassificationKind,
  CriterionResponse,
  BuildingType,
  FloorKind,
  HistoryCategory,
  LocationType,
  PersonType,
  ProjectType,
  RecordStatus,
  ResponsibleRole,
  UnitType,
  UseType,
  FieldKind,
  InterventionProgress,
  OptionList,
  DocumentCategory,
  DocumentRequestStatus,
  AnalysisResult,
  AnamnesisCategory,
  AnamnesisSource,
  EvaluationKind,
  EvaluationRating,
  RecommendationPriority,
  CampaignRole,
  OccurrenceIntensity,
  OccurrenceDistribution,
  CauseStatus,
  MechanismStatus,
  RiskLevel,
  EvolutionStatus,
  InvestigationStatus,
  DiagnosisOutcome,
  UserRole,
  PriorityLevel,
  RecommendationKind,
} from "@prisma/client";
import { BR_STATES, isValidCNPJ, isValidCPF, normalizeDocument } from "@/lib/document";

// ───────────── primitivos reutilizáveis ─────────────

const REQUIRED = "Campo obrigatório.";

export const uuid = z.string().uuid("Identificador inválido.");

/** Texto obrigatório. */
export const reqText = (max: number) =>
  z.string({ required_error: REQUIRED, invalid_type_error: REQUIRED }).trim().min(1, REQUIRED).max(max, `Máximo de ${max} caracteres.`);

/** Texto opcional: vazio/ausente vira null. */
export const optText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Máximo de ${max} caracteres.`)
    .nullish()
    .transform((v) => (v ? v : null));

/** Número opcional: vazio/ausente vira null. */
export const optNumber = (o: { min?: number; max?: number; int?: boolean; label?: string } = {}) =>
  z
    .preprocess(
      (v) => (v === "" || v === undefined || v === null ? null : typeof v === "string" ? Number(v.replace(",", ".")) : v),
      z
        .number({ invalid_type_error: "Informe um número válido." })
        .finite("Informe um número válido.")
        .refine((n) => !o.int || Number.isInteger(n), "Informe um número inteiro.")
        .refine((n) => o.min === undefined || n >= o.min, `Valor mínimo: ${o.min}.`)
        .refine((n) => o.max === undefined || n <= o.max, `Valor máximo: ${o.max}.`)
        .nullable(),
    )
    .transform((v) => v as number | null);

export const optArea = optNumber({ min: 0, max: 999_999_999_999 });

export const code = z
  .string({ required_error: REQUIRED })
  .trim()
  .min(1, REQUIRED)
  .max(40, "Máximo de 40 caracteres.")
  .transform((s) => s.toUpperCase())
  .refine(
    (s) => /^[A-Z0-9][A-Z0-9._/-]*$/.test(s),
    "Use apenas letras, números, ponto, hífen, barra ou sublinhado, sem espaços.",
  );

export const isoDate = z
  .string({ required_error: REQUIRED, invalid_type_error: REQUIRED })
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Data inválida (use AAAA-MM-DD).")
  .refine((s) => {
    const d = new Date(`${s}T00:00:00.000Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s && d.getUTCFullYear() >= 1500 && d.getUTCFullYear() <= 2100;
  }, "Data inválida.");

export const optIsoDate = z
  .union([isoDate, z.literal(""), z.null()])
  .optional()
  .transform((v) => (v ? v : null));

export const toDate = (s: string) => new Date(`${s}T00:00:00.000Z`);

const email = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, "Máximo de 254 caracteres.")
  .email("E-mail inválido.")
  .nullish()
  .or(z.literal(""))
  .transform((v) => (v ? v : null));

const phone = z
  .string()
  .trim()
  .nullish()
  .transform((v) => (v ? v.replace(/\D/g, "") : null))
  .refine((v) => v === null || (v.length >= 10 && v.length <= 13), "Telefone inválido (informe DDD + número).");

const zip = z
  .string()
  .trim()
  .nullish()
  .transform((v) => (v ? v.replace(/\D/g, "") : null))
  .refine((v) => v === null || v.length === 8, "CEP inválido (8 dígitos).");

const stateOpt = z
  .string()
  .trim()
  .nullish()
  .transform((v) => (v ? v.toUpperCase() : null))
  .refine((v) => v === null || (BR_STATES as readonly string[]).includes(v), "UF inválida.");

const stateReq = z
  .string({ required_error: REQUIRED })
  .trim()
  .min(1, REQUIRED)
  .transform((v) => v.toUpperCase())
  .refine((v) => (BR_STATES as readonly string[]).includes(v), "UF inválida.");

const nativeEnum = <T extends Record<string, string>>(e: T, msg = "Valor inválido.") =>
  z.nativeEnum(e, { errorMap: () => ({ message: msg }) });

export const pagination = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

const statusFilter = z.union([nativeEnum(RecordStatus), z.literal("ALL")]).optional();

// ───────────── RF-001 Clientes ─────────────

export const clientSchema = z
  .object({
    personType: nativeEnum(PersonType, "Selecione o tipo de pessoa."),
    name: reqText(200),
    tradeName: optText(200),
    document: z
      .string()
      .trim()
      .nullish()
      .transform((v) => (v ? normalizeDocument(v) : null)),
    email,
    phone,
    addressLine: optText(200),
    addressNumber: optText(20),
    complement: optText(100),
    district: optText(100),
    city: optText(100),
    state: stateOpt,
    zipCode: zip,
    contactName: optText(200),
    notes: optText(4000),
  })
  .superRefine((v, ctx) => {
    if (v.document) {
      const ok = v.personType === "INDIVIDUAL" ? isValidCPF(v.document) : isValidCNPJ(v.document);
      if (!ok) ctx.addIssue({ code: "custom", path: ["document"], message: v.personType === "INDIVIDUAL" ? "CPF inválido." : "CNPJ inválido." });
    }
  })
  .transform((v) => (v.personType === "INDIVIDUAL" ? { ...v, tradeName: null, contactName: null } : v));

export const clientListQuery = pagination.extend({
  q: z.string().trim().max(100).optional(),
  status: statusFilter,
  personType: nativeEnum(PersonType).optional(),
});

// ───────────── RF-003 Caracterização técnica ─────────────

const thisYear = new Date().getUTCFullYear();

export const characteristicsSchema = z.object({
  landAreaM2: optArea,
  builtAreaM2: optArea,
  constructionYear: optNumber({ int: true, min: 1500, max: thisYear }),
  estimatedAgeYears: optNumber({ int: true, min: 0, max: 1000 }),
  useType: nativeEnum(UseType).nullish().transform((v) => v ?? null),
  occupancyType: optText(200),
  constructionTypology: optText(200),
  predominantSystem: optText(200),
  structureInfo: optText(4000),
  expansionsInfo: optText(4000),
  renovationsInfo: optText(4000),
  technicalNotes: optText(4000),
});

// ───────────── RF-002 Empreendimentos ─────────────

export const projectSchema = z
  .object({
    clientId: uuid,
    code,
    name: reqText(200),
    projectType: nativeEnum(ProjectType, "Selecione o tipo de empreendimento."),
    addressLine: reqText(200),
    addressNumber: optText(20),
    complement: optText(100),
    district: optText(100),
    city: reqText(100),
    state: stateReq,
    zipCode: zip,
    latitude: optNumber({ min: -90, max: 90 }),
    longitude: optNumber({ min: -180, max: 180 }),
    description: optText(4000),
    characteristics: characteristicsSchema.optional(),
  })
  .superRefine((v, ctx) => {
    if ((v.latitude === null) !== (v.longitude === null))
      ctx.addIssue({ code: "custom", path: [v.latitude === null ? "latitude" : "longitude"], message: "Informe latitude e longitude juntas." });
  });

export const projectListQuery = pagination.extend({
  q: z.string().trim().max(100).optional(),
  clientId: uuid.optional(),
  projectType: nativeEnum(ProjectType).optional(),
  status: statusFilter,
});

// ───────────── RF-004 Edificações ─────────────

export const buildingSchema = z.object({
  code,
  name: reqText(200),
  buildingType: nativeEnum(BuildingType, "Selecione o tipo de edificação."),
  description: optText(4000),
  builtAreaM2: optArea,
  constructionYear: optNumber({ int: true, min: 1500, max: thisYear }),
  notes: optText(4000),
});

// ───────────── RF-005..008 Localizações e unidades ─────────────

const unitPayload = z.object({
  unitType: nativeEnum(UnitType, "Selecione o tipo de unidade."),
  privateAreaM2: optArea,
});

const locationBase = z.object({
  buildingId: uuid.nullish().transform((v) => v ?? null),
  parentLocationId: uuid.nullish().transform((v) => v ?? null),
  code,
  name: reqText(200),
  locationType: nativeEnum(LocationType, "Selecione o tipo."),
  areaClass: nativeEnum(AreaClass).optional(),
  floorKind: nativeEnum(FloorKind).nullish().transform((v) => v ?? null),
  floorOrder: optNumber({ int: true, min: -200, max: 500 }),
  elevationM: optNumber({ min: -1000, max: 10000 }),
  areaM2: optArea,
  description: optText(4000),
  unit: unitPayload.nullish().transform((v) => v ?? null),
  /** Tipo personalizado da organização (lista LOCATION_TYPE); quando informado, locationType vira OTHER. */
  customTypeId: uuid.nullish().transform((v) => v ?? null),
});

export const locationCreateSchema = locationBase;

/** Atualização parcial (o tipo e a posição na árvore não mudam aqui; use /move). */
export const locationUpdateSchema = locationBase
  .omit({ buildingId: true, parentLocationId: true })
  .partial();

export const locationMoveSchema = z.object({
  parentLocationId: uuid.nullable(),
  buildingId: uuid.nullable().optional(),
});

export const reorderSchema = z.object({ direction: z.enum(["up", "down"]) });

export const locationSearchQuery = z.object({
  q: z.string().trim().max(100).optional(),
  type: nativeEnum(LocationType).optional(),
  areaClass: nativeEnum(AreaClass).optional(),
  status: statusFilter,
});

export const unitListQuery = z.object({
  q: z.string().trim().max(100).optional(),
  unitType: nativeEnum(UnitType).optional(),
  status: statusFilter,
});

export const reactivateSchema = z.object({ includeDescendants: z.boolean().optional() }).optional();

// ───────────── RF-009 Responsáveis ─────────────

export const responsibleSchema = z.object({
  name: reqText(200),
  companyName: optText(200),
  email,
  phone,
  professionalRegistration: optText(100),
  notes: optText(2000),
});

export const responsibleListQuery = z.object({
  q: z.string().trim().max(100).optional(),
  status: statusFilter,
});

export const assignmentCreateSchema = z
  .object({
    responsibleId: uuid.optional(),
    responsible: responsibleSchema.optional(),
    role: nativeEnum(ResponsibleRole, "Selecione a função."),
    roleDetail: optText(100),
    startDate: isoDate,
    endDate: optIsoDate,
    notes: optText(2000),
  })
  .superRefine((v, ctx) => {
    if (!!v.responsibleId === !!v.responsible)
      ctx.addIssue({ code: "custom", path: ["responsibleId"], message: "Selecione um responsável existente ou cadastre um novo." });
    if (v.endDate && v.endDate < v.startDate)
      ctx.addIssue({ code: "custom", path: ["endDate"], message: "A data de término não pode ser anterior ao início." });
    if (v.role === "OTHER" && !v.roleDetail)
      ctx.addIssue({ code: "custom", path: ["roleDetail"], message: "Descreva a função." });
  });

export const assignmentUpdateSchema = z
  .object({
    role: nativeEnum(ResponsibleRole),
    roleDetail: optText(100),
    startDate: isoDate,
    endDate: optIsoDate,
    notes: optText(2000),
  })
  .partial()
  .superRefine((v, ctx) => {
    if (v.startDate && v.endDate && v.endDate < v.startDate)
      ctx.addIssue({ code: "custom", path: ["endDate"], message: "A data de término não pode ser anterior ao início." });
  });

export const assignmentListQuery = z.object({
  current: z.enum(["true", "false"]).optional(),
});

// ───────────── RF-010 Histórico ─────────────

export const historySchema = z.object({
  category: nativeEnum(HistoryCategory, "Selecione a categoria."),
  title: reqText(200),
  description: optText(8000),
  occurredOn: isoDate,
  notes: optText(4000),
});

export const historyListQuery = z.object({
  category: nativeEnum(HistoryCategory).optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
  order: z.enum(["asc", "desc"]).default("asc"),
  includeVoided: z.enum(["true", "false"]).optional(),
});

export const voidSchema = z.object({ reason: reqText(500) });

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("E-mail inválido."),
  password: z.string().min(1, REQUIRED).max(200),
});

export type ClientInput = z.output<typeof clientSchema>;
export type ProjectInput = z.output<typeof projectSchema>;
export type CharacteristicsInput = z.output<typeof characteristicsSchema>;
export type BuildingInput = z.output<typeof buildingSchema>;
export type LocationCreateInput = z.output<typeof locationCreateSchema>;
export type LocationUpdateInput = z.output<typeof locationUpdateSchema>;
export type ResponsibleInput = z.output<typeof responsibleSchema>;
export type AssignmentCreateInput = z.output<typeof assignmentCreateSchema>;
export type AssignmentUpdateInput = z.output<typeof assignmentUpdateSchema>;
export type HistoryInput = z.output<typeof historySchema>;


// ═════════════ MOD-02 – Catálogo técnico e sistemas prediais ═════════════

export const catalogItemSchema = z.object({
  kind: nativeEnum(CatalogItemKind, "Selecione o nível do item."),
  parentId: z.string().uuid("Identificador inválido.").nullish().transform((v) => v ?? null),
  code,
  name: reqText(200),
  description: optText(4000),
});
/** Edição: o nível não muda; o pai pode mudar (mover na árvore). */
export const catalogItemUpdateSchema = catalogItemSchema.omit({ kind: true });

export const componentSchema = z.object({
  typeId: uuid,
  locationId: z.string().uuid("Identificador inválido.").nullish().transform((v) => v ?? null),
  name: reqText(200),
  tag: optText(60),
  manufacturer: optText(120),
  model: optText(120),
  serialNumber: optText(120),
  installedOn: optIsoDate,
  description: optText(4000),
  notes: optText(4000),
  /** NH03: sistema do pavimento onde o componente está; quando informado, define o local. */
  locationSystemId: uuid.nullish().transform((v) => v ?? null),
});
/** O tipo é imutável depois do cadastro. */
export const componentUpdateSchema = componentSchema.omit({ typeId: true });

export const componentQuery = z.object({
  q: z.string().trim().max(100).optional(),
  systemId: z.string().uuid().optional(),
  typeId: z.string().uuid().optional(),
  locationId: z.string().uuid().optional(),
  locationSystemId: z.string().uuid().optional(),
  status: statusFilter,
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const projectSystemSchema = z.object({ systemId: uuid, notes: optText(2000) });

export const normSchema = z.object({
  code: reqText(60),
  title: reqText(300),
  issuer: optText(120),
  description: optText(4000),
});
export const normEditionSchema = z.object({
  edition: reqText(60),
  publishedOn: optIsoDate,
  isCurrent: z.boolean().optional().default(false),
  notes: optText(2000),
});
export const normSectionSchema = z.object({
  ref: reqText(40),
  title: reqText(300),
  summary: optText(4000),
});
export const normLinkSchema = z.object({ sectionId: uuid, notes: optText(1000) });

export const criterionSchema = z
  .object({
    code,
    label: reqText(300),
    description: optText(2000),
    responseType: nativeEnum(CriterionResponse, "Selecione o tipo de resposta."),
    required: z.boolean().optional().default(true),
    unit: optText(30),
    minValue: optNumber({ min: -1e9, max: 1e9 }),
    maxValue: optNumber({ min: -1e9, max: 1e9 }),
    options: z.array(z.string().trim().min(1, "Opção vazia.").max(100, "Máximo de 100 caracteres.")).max(20, "Máximo de 20 opções.").optional().default([]),
  })
  .superRefine((v, ctx) => {
    if (v.responseType === "SINGLE_CHOICE") {
      const uniq = new Set(v.options.map((o) => o.toLowerCase()));
      if (v.options.length < 2) ctx.addIssue({ code: "custom", path: ["options"], message: "Informe ao menos duas opções." });
      else if (uniq.size !== v.options.length) ctx.addIssue({ code: "custom", path: ["options"], message: "As opções não podem se repetir." });
    }
    if (v.responseType !== "SINGLE_CHOICE" && v.options.length) ctx.addIssue({ code: "custom", path: ["options"], message: "Opções só se aplicam a resposta de escolha única." });
    if (v.responseType !== "NUMBER" && (v.minValue !== null || v.maxValue !== null || v.unit))
      ctx.addIssue({ code: "custom", path: ["minValue"], message: "Unidade e limites só se aplicam a resposta numérica." });
    if (v.minValue !== null && v.maxValue !== null && v.minValue > v.maxValue)
      ctx.addIssue({ code: "custom", path: ["maxValue"], message: "O máximo não pode ser menor que o mínimo." });
  });

export const manifestationSchema = z.object({
  code,
  name: reqText(200),
  description: optText(4000),
  typicalCauses: optText(4000),
  classificationIds: z.array(uuid).max(50).optional().default([]),
});
export const LEVELED_KINDS = ["SEVERITY", "RISK", "URGENCY"] as const;
export const classificationSchema = z
  .object({
    code,
    name: reqText(200),
    kind: nativeEnum(ClassificationKind, "Selecione a dimensão."),
    description: optText(4000),
    level: optNumber({ int: true, min: 1, max: 4 }),
  })
  .superRefine((v, c) => {
    if (v.level !== null && !(LEVELED_KINDS as readonly string[]).includes(v.kind))
      c.addIssue({ code: "custom", path: ["level"], message: "Nível só se aplica a gravidade, risco e urgência." });
  });

// ═════════════ Melhorias (dez/2026) ═════════════

export const optionListSchema = nativeEnum(OptionList, "Lista inválida.");
export const optionCreateSchema = z.object({ name: reqText(120), code: code.optional() });
export const optionUpdateSchema = z.object({ name: reqText(120) });

const optUuid = uuid.nullish().transform((v) => v ?? null);

export const interventionSchema = z
  .object({
    typeId: uuid,
    name: reqText(200),
    description: optText(4000),
    startDate: optIsoDate,
    endDate: optIsoDate,
    progress: nativeEnum(InterventionProgress, "Selecione a situação.").optional().default("PLANNED"),
    locationId: optUuid,
    notes: optText(4000),
    areas: z
      .array(z.object({ categoryId: uuid, areaM2: optArea, description: optText(1000) }))
      .max(30, "Máximo de 30 categorias.")
      .optional()
      .default([]),
    componentIds: z.array(uuid).max(300, "Máximo de 300 componentes.").optional().default([]),
  })
  .superRefine((v, c) => {
    if (v.startDate && v.endDate && v.endDate < v.startDate) c.addIssue({ code: "custom", path: ["endDate"], message: "A data de término não pode ser anterior ao início." });
    const cats = v.areas.map((a) => a.categoryId);
    if (new Set(cats).size !== cats.length) c.addIssue({ code: "custom", path: ["areas"], message: "Cada categoria só pode aparecer uma vez." });
  });
export const interventionQuery = z.object({ status: statusFilter, typeId: z.string().uuid().optional(), componentId: z.string().uuid().optional() });

export const locationSystemSchema = z.object({ systemId: uuid, integratedSystemId: optUuid, notes: optText(2000) });
export const locationSystemUpdateSchema = z.object({ integratedSystemId: optUuid, notes: optText(2000) });
export const integratedSystemSchema = z.object({ systemId: uuid, name: reqText(200), description: optText(2000), memberIds: z.array(uuid).max(200).optional().default([]) });
export const integratedSystemUpdateSchema = z.object({ name: reqText(200), description: optText(2000) });

export const typeFieldSchema = z
  .object({
    code,
    label: reqText(200),
    kind: nativeEnum(FieldKind, "Selecione o tipo do campo."),
    unit: optText(30),
    options: z.array(z.string().trim().min(1, "Opção vazia.").max(100, "Máximo de 100 caracteres.")).max(30, "Máximo de 30 opções.").optional().default([]),
    required: z.boolean().optional().default(false),
  })
  .superRefine((v, c) => {
    if (v.kind === "SELECT") {
      if (v.options.length < 2) c.addIssue({ code: "custom", path: ["options"], message: "Informe ao menos duas opções." });
      else if (new Set(v.options.map((o) => o.toLowerCase())).size !== v.options.length) c.addIssue({ code: "custom", path: ["options"], message: "As opções não podem se repetir." });
    } else if (v.options.length) c.addIssue({ code: "custom", path: ["options"], message: "Opções só se aplicam a campos de lista." });
    if (v.kind !== "NUMBER" && v.unit) c.addIssue({ code: "custom", path: ["unit"], message: "Unidade só se aplica a campos numéricos." });
  });

export const componentParamsSchema = z.object({ params: z.record(z.unknown()) });
/** Campos técnicos opcionais enviados junto com o cadastro do componente. */
export const componentInitialParamsSchema = z.object({ params: z.record(z.unknown()).optional() });
export const exclusionSchema = z.object({ reason: optText(500) });
export const photoCaptionSchema = optText(300);

// ═════════════ MOD-03: gestão documental e levantamento de dados ═════════════

export const documentTypeSchema = z.object({
  name: reqText(200),
  code: code.optional(),
  category: nativeEnum(DocumentCategory, "Selecione a classe do documento."),
  description: optText(2000),
  requiresExpiry: z.boolean().optional().default(false),
  inDefaultChecklist: z.boolean().optional().default(false),
});

export const requirementSchema = z.object({
  documentTypeId: uuid,
  title: optText(200),
  description: optText(2000),
  mandatory: z.boolean().optional().default(true),
  dueDate: optIsoDate,
  notes: optText(2000),
});
export const requirementStatusSchema = z
  .object({
    requestStatus: nativeEnum(DocumentRequestStatus, "Selecione a situação."),
    date: optIsoDate,
    requestedFrom: optText(200),
    dueDate: optIsoDate,
    reason: optText(1000),
    notes: optText(2000),
  })
  .superRefine((v, c) => {
    if (v.requestStatus === "UNAVAILABLE" && !v.reason) c.addIssue({ code: "custom", path: ["reason"], message: "Informe por que o documento está indisponível." });
  });

export const documentMetaSchema = z
  .object({
    documentTypeId: uuid,
    requirementId: uuid.nullish().transform((v) => v ?? null),
    title: reqText(300),
    documentNumber: optText(100),
    issuer: optText(200),
    technicalResponsible: optText(200),
    issueDate: optIsoDate,
    expiryDate: optIsoDate,
    notes: optText(4000),
  })
  .superRefine((v, c) => {
    if (v.issueDate && v.expiryDate && v.expiryDate < v.issueDate) c.addIssue({ code: "custom", path: ["expiryDate"], message: "O vencimento não pode ser anterior à emissão." });
  });
export const documentQuery = z.object({
  q: z.string().trim().max(200).optional(),
  category: nativeEnum(DocumentCategory, "Classe inválida.").optional(),
  documentTypeId: z.string().uuid().optional(),
  validity: z.enum(["EXPIRED", "EXPIRING", "VALID", "MISSING", "NONE"]).optional(),
  systemId: z.string().uuid().optional(),
  componentId: z.string().uuid().optional(),
  status: statusFilter,
});
export const documentLinkSchema = z
  .object({ systemId: uuid.nullish().transform((v) => v ?? null), componentId: uuid.nullish().transform((v) => v ?? null) })
  .superRefine((v, c) => {
    if (!v.systemId === !v.componentId) c.addIssue({ code: "custom", path: ["systemId"], message: "Escolha um sistema ou um componente." });
  });
export const analysisSchema = z.object({
  versionId: uuid.nullish().transform((v) => v ?? null),
  result: nativeEnum(AnalysisResult, "Selecione o resultado."),
  summary: reqText(4000),
  reservations: optText(4000),
  analyzedOn: isoDate,
  analystName: optText(200),
});
export const analysisVoidSchema = z.object({ reason: reqText(500) });

export const anamnesisSchema = z
  .object({
    category: nativeEnum(AnamnesisCategory, "Selecione o assunto."),
    title: reqText(200),
    description: reqText(8000),
    occurredOn: optIsoDate,
    periodText: optText(100),
    source: nativeEnum(AnamnesisSource, "Selecione a fonte.").optional().default("INTERVIEW"),
    informantName: optText(200),
    informantRole: optText(200),
    responsibleId: uuid.nullish().transform((v) => v ?? null),
    systemId: uuid.nullish().transform((v) => v ?? null),
    componentId: uuid.nullish().transform((v) => v ?? null),
    recordedOn: optIsoDate,
  })
  .superRefine((v, c) => {
    if (v.category === "RESPONSIBLE_ACCOUNT" && !v.informantName && !v.responsibleId)
      c.addIssue({ code: "custom", path: ["informantName"], message: "Informe quem fez o relato." });
  });
export const anamnesisQuery = z.object({ category: nativeEnum(AnamnesisCategory, "Assunto inválido.").optional(), status: statusFilter });

export const evaluationSchema = z.object({
  kind: nativeEnum(EvaluationKind, "Selecione o tipo de avaliação."),
  title: reqText(200),
  campaignRef: optText(200),
  evaluatedOn: isoDate,
  rating: nativeEnum(EvaluationRating, "Selecione o conceito.").nullish().transform((v) => v ?? null),
  basis: optText(10000),
  occupation: optText(4000),
  unavailableInfo: optText(4000),
  limitations: optText(4000),
  conclusion: optText(10000),
  recommendations: z
    .array(z.object({ text: reqText(2000), priority: nativeEnum(RecommendationPriority, "Prioridade inválida.").optional().default("MEDIUM") }))
    .max(50, "Máximo de 50 recomendações.")
    .optional()
    .default([]),
  documentIds: z.array(uuid).max(200).optional().default([]),
  anamnesisIds: z.array(uuid).max(200).optional().default([]),
});
export const evaluationQuery = z.object({ kind: nativeEnum(EvaluationKind, "Tipo inválido.").optional(), status: statusFilter });

// ═════════════ MOD-04: campanhas e instrumentos ═════════════

export const campaignSchema = z
  .object({
    title: reqText(200),
    scopeDescription: reqText(4000),
    plannedStart: isoDate,
    plannedEnd: isoDate,
    notes: optText(4000),
    members: z
      .array(z.object({ userId: uuid, role: nativeEnum(CampaignRole, "Selecione a função.") }), { required_error: "Informe a equipe." })
      .min(1, "Informe pelo menos um responsável.")
      .max(50),
    scopeAreas: z.array(z.object({ buildingId: uuid.nullish().transform((v) => v ?? null), locationId: uuid.nullish().transform((v) => v ?? null) })).max(200).default([]),
    scopeSystemIds: z.array(uuid).min(1, "Selecione pelo menos um sistema.").max(200),
  })
  .superRefine((v, c) => {
    if (v.plannedEnd < v.plannedStart) c.addIssue({ code: "custom", path: ["plannedEnd"], message: "O fim previsto deve ser igual ou posterior ao início." });
    if (!v.members.some((m) => m.role === "LEAD")) c.addIssue({ code: "custom", path: ["members"], message: "Indique pelo menos um coordenador." });
    if (new Set(v.members.map((m) => m.userId)).size !== v.members.length) c.addIssue({ code: "custom", path: ["members"], message: "Usuário repetido na equipe." });
    v.scopeAreas.forEach((a, i) => {
      if (!a.buildingId === !a.locationId) c.addIssue({ code: "custom", path: ["scopeAreas", i], message: "Cada área do escopo é uma edificação ou um local." });
    });
  });
export const campaignStatusSchema = z.object({
  action: z.enum(["start", "complete", "cancel", "reopen"], { errorMap: () => ({ message: "Ação inválida." }) }),
  reason: optText(1000),
});
export const recordsQuery = z.object({
  coverage: z.enum(["PENDING", "COMPLETE", "PARTIAL", "INACCESSIBLE", "NOT_APPLICABLE"]).optional(),
  q: optText(100),
  scope: z.enum(["in", "out", "all"]).optional().default("in"),
});
export const conflictResolveSchema = z.object({ choice: z.enum(["SERVER", "CLIENT"], { errorMap: () => ({ message: "Escolha qual valor manter." }) }) });

export const instrumentSchema = z
  .object({
    code,
    name: reqText(200),
    manufacturer: optText(200),
    model: optText(200),
    serialNumber: optText(100),
    calibratedOn: optIsoDate,
    calibrationDueOn: optIsoDate,
    certificateRef: optText(200),
    notes: optText(2000),
  })
  .superRefine((v, c) => {
    if (v.calibratedOn && v.calibrationDueOn && v.calibrationDueOn < v.calibratedOn)
      c.addIssue({ code: "custom", path: ["calibrationDueOn"], message: "A validade deve ser posterior à calibração." });
  });
export const instrumentQuery = z.object({ status: statusFilter, q: optText(100) });

// ═════════════ MOD-05: caracterização, diagnóstico e validação ═════════════

const optEnum = <T extends Record<string, string>>(e: T, msg: string) => nativeEnum(e, msg).nullish().or(z.literal("")).transform((v) => (v ? (v as T[keyof T]) : null));
const optUuid5 = uuid.nullish().or(z.literal("")).transform((v) => (v ? v : null));

/** Campos editáveis na análise da ocorrência. Só os campos enviados são alterados. */
export const occurrenceAnalysisSchema = z
  .object({
    title: reqText(200),
    description: optText(4000),
    manifestationId: optUuid5,
    manifestationText: optText(300),
    locationDetail: optText(300),
    pointLocationId: optUuid5,
    irregularityTypeId: optUuid5,
    normReference: optText(500),
    classificationIds: z.array(uuid).max(20),
    normSectionIds: z.array(uuid).max(30),
    extentValue: optNumber({ min: 0, max: 1e10 }),
    extentUnit: optText(20),
    extentDescription: optText(500),
    intensity: optEnum(OccurrenceIntensity, "Intensidade inválida."),
    distribution: optEnum(OccurrenceDistribution, "Distribuição inválida."),
    causeStatus: optEnum(CauseStatus, "Situação da causa inválida."),
    causeDescription: optText(4000),
    causeBasis: optText(4000),
    mechanismStatus: optEnum(MechanismStatus, "Situação do mecanismo inválida."),
    mechanismDescription: optText(4000),
    observedEffects: optText(4000),
    potentialEffects: optText(4000),
    riskSafety: optEnum(RiskLevel, "Nível inválido."),
    riskHabitability: optEnum(RiskLevel, "Nível inválido."),
    riskFunctionality: optEnum(RiskLevel, "Nível inválido."),
    riskDescription: optText(4000),
    evolution: optEnum(EvolutionStatus, "Evolução inválida."),
    evolutionEvidence: optText(4000),
    previousOccurrenceId: optUuid5,
  })
  .partial();
export const occurrenceListQuery = z.object({
  q: optText(100),
  campaignId: uuid.optional(),
  diagnosis: z.enum(["NONE", "DRAFT", "IN_REVIEW", "RETURNED", "APPROVED"]).optional(),
  priority: z.enum(["P1", "P2", "P3", "NONE"]).optional(),
  systemId: uuid.optional(),
  areaId: uuid.optional(),
  pending: z.enum(["1"]).optional(),
  immediate: z.enum(["1"]).optional(),
  risk: z.enum(["HIGH", "MEDIUM"]).optional(),
  investigation: z.enum(["OPEN"]).optional(),
  status: statusFilter,
});
export const evidenceSchema = z.object({ kind: z.enum(["photo", "measurement", "audio"]), itemId: uuid, linked: z.boolean() });
export const occurrenceDocumentSchema = z.object({ documentId: uuid, note: optText(500) });
export const investigationSchema = z
  .object({
    kind: reqText(200),
    specialty: optText(200),
    justification: reqText(4000),
    referredTo: optText(200),
    investigationStatus: nativeEnum(InvestigationStatus, "Selecione a situação.").default("NEEDED"),
    requestedOn: optIsoDate,
    dueOn: optIsoDate,
    completedOn: optIsoDate,
    resultSummary: optText(8000),
    documentId: optUuid5,
  })
  .superRefine((v, c) => {
    const st = v.investigationStatus;
    if (["REQUESTED", "IN_PROGRESS", "COMPLETED"].includes(st)) {
      if (!v.referredTo) c.addIssue({ code: "custom", path: ["referredTo"], message: "Informe para quem foi encaminhada." });
      if (!v.requestedOn) c.addIssue({ code: "custom", path: ["requestedOn"], message: "Informe a data do encaminhamento." });
    }
    if (st === "COMPLETED") {
      if (!v.completedOn) c.addIssue({ code: "custom", path: ["completedOn"], message: "Informe a data de conclusão." });
      if (!v.resultSummary) c.addIssue({ code: "custom", path: ["resultSummary"], message: "Resuma o resultado da avaliação." });
    }
    if (v.dueOn && v.requestedOn && v.dueOn < v.requestedOn) c.addIssue({ code: "custom", path: ["dueOn"], message: "O prazo deve ser posterior ao encaminhamento." });
  });
export const diagnosisSchema = z.object({
  limitations: optText(4000),
  outcome: optEnum(DiagnosisOutcome, "Resultado inválido."),
  conclusion: optText(10000),
  basis: optText(10000),
  inconclusiveReason: optText(4000),
  prognosisEvolution: optText(4000),
  prognosisConsequences: optText(4000),
  prognosisBasis: optText(4000),
});
export const reviewSchema = z.object({ decision: z.enum(["APPROVED", "RETURNED"], { errorMap: () => ({ message: "Escolha aprovar ou devolver." }) }), comments: optText(4000) })
  .superRefine((v, c) => { if (v.decision === "RETURNED" && !v.comments) c.addIssue({ code: "custom", path: ["comments"], message: "Explique o que precisa ser ajustado." }); });
export const nonConformitySchema = z.object({
  title: reqText(200),
  description: reqText(4000),
  documentId: optUuid5,
  requirementId: optUuid5,
  campaignId: optUuid5,
  normReference: optText(500),
  normSectionId: optUuid5,
});
export const ncResolveSchema = z.object({ resolution: reqText(4000) });

// Usuários (mínimo para equipe e revisores técnicos)
const PROFILE_ENUM = z.enum(["ADMINISTRATOR", "ENGINEER", "INSPECTOR", "REVIEWER", "CLIENT"], { errorMap: () => ({ message: "Selecione o perfil." }) });
const userBase = {
  name: reqText(200),
  /** MOD-14: perfil de acesso. Sem perfil, vale o papel informado (compatibilidade). */
  profile: PROFILE_ENUM.optional(),
  role: nativeEnum(UserRole, "Selecione o perfil.").optional(),
  readOnly: z.boolean().default(false),
  technicalReviewer: z.boolean().default(false),
  professionalRegistry: optText(100),
  allProjects: z.boolean().optional(),
  projectIds: z.array(uuid).max(1000).optional(),
};
const userRefine = (v: { profile?: string; role?: string; technicalReviewer: boolean; professionalRegistry: string | null }, c: z.RefinementCtx) => {
  if (!v.profile && !v.role) c.addIssue({ code: "custom", path: ["profile"], message: "Selecione o perfil." });
  if ((v.technicalReviewer || v.profile === "REVIEWER") && !v.professionalRegistry) c.addIssue({ code: "custom", path: ["professionalRegistry"], message: "Informe o registro profissional (CREA/CAU)." });
};
export const userCreateSchema = z.object({
  ...userBase,
  email: z.string().trim().toLowerCase().email("E-mail inválido.").max(200),
  password: z.string().min(12, "A senha inicial deve ter pelo menos 12 caracteres.").max(200),
}).superRefine(userRefine);
export const userUpdateSchema = z.object(userBase).superRefine(userRefine);

// ═════════════ MOD-06/MOD-07: prioridades, risco, recomendações, cenários ═════════════

const isoDateTime = z.string({ required_error: REQUIRED }).refine((v) => !Number.isNaN(Date.parse(v)), "Data e hora inválidas.");
export const priorityCriterionSchema = z.object({
  level: nativeEnum(PriorityLevel, "Selecione a prioridade."),
  title: reqText(200),
  description: reqText(4000),
  normSectionId: optUuid5,
  normReference: optText(500),
});
export const methodologySchema = z
  .object({
    code,
    name: reqText(200),
    description: optText(2000),
    probabilityLabel: reqText(60),
    consequenceLabel: reqText(60),
    probabilityLevels: z.array(reqText(60)).min(2, "Informe pelo menos 2 níveis.").max(10, "No máximo 10 níveis."),
    consequenceLevels: z.array(reqText(60)).min(2, "Informe pelo menos 2 níveis.").max(10, "No máximo 10 níveis."),
    bands: z.array(z.object({ max: z.number().int().min(1), label: reqText(60) })).min(1, "Informe pelo menos uma faixa.").max(10),
  })
  .superRefine((v, c) => {
    const top = v.probabilityLevels.length * v.consequenceLevels.length;
    const sorted = [...v.bands].sort((a, b) => a.max - b.max);
    if (sorted.some((b, i) => i > 0 && b.max === sorted[i - 1].max)) c.addIssue({ code: "custom", path: ["bands"], message: "Os limites das faixas devem ser diferentes." });
    if (sorted[sorted.length - 1].max < top) c.addIssue({ code: "custom", path: ["bands"], message: `A última faixa deve ir até ${top} (maior resultado possível).` });
  });
export const assessmentSchema = z.object({
  priority: nativeEnum(PriorityLevel, "Selecione P1, P2 ou P3."),
  criterionId: optUuid5,
  justification: optText(4000),
  treatmentDeadline: optIsoDate,
  deadlineNote: optText(500),
  immediateRisk: z.boolean().default(false),
  immediateMeasures: optText(4000),
  reclassificationReason: optText(4000),
  methodologyId: optUuid5,
  probabilityLevel: optNumber({ min: 1, max: 10, int: true }),
  consequenceLevel: optNumber({ min: 1, max: 10, int: true }),
}).superRefine((v, c) => {
  if (v.immediateRisk && !v.immediateMeasures) c.addIssue({ code: "custom", path: ["immediateMeasures"], message: "Descreva as medidas imediatas necessárias." });
  if (v.methodologyId && (!v.probabilityLevel || !v.consequenceLevel)) c.addIssue({ code: "custom", path: ["probabilityLevel"], message: "Informe os dois níveis da matriz." });
});
export const safetyCommunicationSchema = z.object({
  communicatedAt: isoDateTime,
  communicatedTo: reqText(200),
  channel: reqText(100),
  message: reqText(4000),
  measuresTaken: optText(4000),
});
export const recommendationSchema = z.object({
  kind: nativeEnum(RecommendationKind, "Selecione o tipo de ação."),
  title: reqText(200),
  description: reqText(8000),
  suggestedDeadline: optIsoDate,
});
export const scenarioSchema = z.object({
  title: reqText(200),
  assumption: optText(2000),
  expectedEvolution: reqText(4000),
  consequences: optText(4000),
  horizon: optText(200),
  basis: reqText(4000),
});
export const compareQuery = z.object({ a: uuid, b: uuid });

// ═════════════ MOD-11 — Plano de ação ═════════════

const optUuid11 = uuid.nullish().or(z.literal("")).transform((v) => (v ? v : null));
const uuidList = z.array(uuid).max(500).default([]);

export const actionPlanSchema = z.object({
  title: reqText(200),
  objective: optText(4000),
  campaignId: optUuid11,
});
/** RF-125: gera o plano a partir das recomendações e ocorrências escolhidas. Valores padrão completam o que a origem não tem. */
export const actionPlanGenerateSchema = actionPlanSchema.extend({
  recommendationIds: uuidList,
  occurrenceIds: uuidList,
  defaultResponsibleId: optUuid11,
  defaultDueDate: optIsoDate,
});
export const actionSchema = z.object({
  occurrenceId: uuid,
  recommendationId: optUuid11,
  title: reqText(200),
  description: optText(4000),
  justification: reqText(4000),
  acceptanceCriteria: optText(4000),
  responsibleId: uuid,
  dueDate: isoDate,
  requiresValidation: z.boolean().default(true),
});
export const actionUpdateSchema = actionSchema.omit({ occurrenceId: true, recommendationId: true }).extend({
  changeReason: optText(1000),
});
export const actionStatusSchema = z.object({
  status: z.enum(["PENDING", "IN_PROGRESS", "BLOCKED", "DONE"], { errorMap: () => ({ message: "Situação inválida." }) }),
  reason: optText(2000),
});
export const actionReviewSchema = z.object({
  decision: z.enum(["APPROVE", "REJECT"], { errorMap: () => ({ message: "Escolha aprovar ou devolver." }) }),
  note: optText(4000),
});
export const reinspectionSchema = z.object({
  inspectedOn: isoDate,
  result: z.enum(["RESOLVED", "PARTIAL", "NOT_RESOLVED"], { errorMap: () => ({ message: "Selecione o resultado." }) }),
  notes: reqText(4000),
  campaignId: optUuid11,
});
export const actionListQuery = z.object({
  status: z.enum(["PENDING", "IN_PROGRESS", "BLOCKED", "DONE", "OPEN"]).optional().catch(undefined),
  overdue: z.literal("1").optional().catch(undefined),
  priority: z.enum(["P1", "P2", "P3", "NONE"]).optional().catch(undefined),
  responsibleId: uuid.optional().catch(undefined),
  planId: uuid.optional().catch(undefined),
});

// ═════════════ MOD-08 — Laudo ═════════════

const SECTION_KEYS = ["identificacao", "caracterizacao", "metodologia", "documentacao", "anamnese", "escopo", "ocorrencias", "classificacao", "recomendacoes", "avaliacoes", "conclusao", "limitacoes", "responsabilidade"] as const;
export const reportTemplateVersionSchema = z.object({
  name: reqText(200),
  changeNote: reqText(1000),
  sections: z.array(z.object({ key: z.enum(SECTION_KEYS), title: reqText(200), intro: optText(4000) })).min(1).max(SECTION_KEYS.length)
    .refine((a) => new Set(a.map((s) => s.key)).size === a.length, "Seção repetida."),
});
export const reportCreateSchema = z.object({ campaignId: uuid, title: reqText(300) });
const uuidArr = z.array(uuid).max(2000);
export const reportRevisionSchema = z.object({
  title: reqText(300).optional(),
  templateId: uuid,
  buildingDescription: optText(20000),
  methodology: optText(20000),
  procedures: optText(20000),
  conclusion: optText(20000),
  limitations: optText(20000),
  objective: optText(20000),
  siteRepresentative: optText(300),
  documentAnalysis: optText(20000),
  overallOpinion: optText(2000),
  technicalLeadId: optUuid11,
  responsibilityKind: z.enum(["ART", "RRT", "TRT"]).nullish().or(z.literal("")).transform((v) => (v ? v : null)),
  responsibilityNumber: optText(60),
  occurrenceIds: uuidArr,
  photoIds: uuidArr,
  anamnesisIds: uuidArr,
  evaluationIds: uuidArr,
});
export const reportNewRevisionSchema = z.object({ reason: reqText(2000) });

// ═════════════ MOD-09 — Plano de manutenção ═════════════

const money = z.union([z.number(), z.string()]).nullish().transform((v, c) => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/\./g, "").replace(",", "."));
  if (!Number.isFinite(n) || n < 0 || n > 1e11) { c.addIssue({ code: "custom", message: "Valor inválido." }); return z.NEVER; }
  return Math.round(n * 100) / 100;
});
export const maintenancePlanSchema = z.object({
  title: reqText(200),
  description: optText(4000),
  startDate: isoDate,
  horizonMonths: z.coerce.number({ invalid_type_error: "Informe o horizonte." }).int().min(1, "Mínimo 1 mês.").max(120, "Máximo 120 meses."),
});
export const maintenanceActivitySchema = z
  .object({
    target: z.enum(["SYSTEM", "COMPONENT"], { errorMap: () => ({ message: "Escolha sistema ou componente." }) }),
    systemId: optUuid11,
    componentId: optUuid11,
    title: reqText(200),
    maintenanceType: z.enum(["PREVENTIVE", "CORRECTIVE", "ROUTINE", "PREDICTIVE"], { errorMap: () => ({ message: "Selecione o tipo de manutenção." }) }),
    frequencyUnit: z.enum(["DAYS", "WEEKS", "MONTHS", "YEARS", "ONCE"], { errorMap: () => ({ message: "Selecione a periodicidade." }) }),
    frequencyValue: z.union([z.number(), z.string()]).nullish().transform((v) => (v === null || v === undefined || v === "" ? null : Number(v))),
    periodicityBasis: reqText(1000),
    firstDueDate: isoDate,
    procedure: reqText(8000),
    verification: reqText(4000),
    responsibleId: uuid,
    referenceNotes: optText(4000),
    documentIds: z.array(uuid).max(50).default([]),
    normSectionIds: z.array(uuid).max(50).default([]),
    materials: optText(4000),
    equipment: optText(4000),
    labor: optText(4000),
    estimatedCost: money,
    costBasis: optText(1000),
  })
  .superRefine((v, c) => {
    if (v.target === "SYSTEM" && !v.systemId) c.addIssue({ code: "custom", path: ["systemId"], message: "Selecione o sistema." });
    if (v.target === "COMPONENT" && !v.componentId) c.addIssue({ code: "custom", path: ["componentId"], message: "Selecione o componente." });
    if (v.frequencyUnit !== "ONCE" && (!v.frequencyValue || !Number.isInteger(v.frequencyValue) || v.frequencyValue < 1 || v.frequencyValue > 1000))
      c.addIssue({ code: "custom", path: ["frequencyValue"], message: "Informe o intervalo (número inteiro de 1 a 1000)." });
  });
export const maintenanceExecutionSchema = z.object({
  dueDate: isoDate,
  executedOn: isoDate,
  executedBy: reqText(200),
  notes: optText(4000),
  actualCost: money,
});
export const maintenanceRevisionSchema = z.object({
  source: z.enum(["INITIAL", "INSPECTION", "INTERVENTION", "PERIODIC_REVIEW", "OTHER"], { errorMap: () => ({ message: "Selecione a origem da revisão." }) }),
  campaignId: optUuid11,
  interventionId: optUuid11,
  reason: reqText(2000),
});
export const calendarQuery = z.object({
  from: isoDate.optional().catch(undefined),
  to: isoDate.optional().catch(undefined),
  state: z.enum(["PLANNED", "PENDING", "OVERDUE", "DONE"]).optional().catch(undefined),
});

// ═════════════ MOD-10 — Plano de reforma ═════════════

const int = (min: number, max: number, msg: string) => z.union([z.number(), z.string()]).transform((v, c) => {
  const n = typeof v === "number" ? v : Number(String(v).trim());
  if (String(v).trim() === "" || !Number.isInteger(n) || n < min || n > max) { c.addIssue({ code: "custom", message: msg }); return z.NEVER; }
  return n;
});
const optInt = (min: number, max: number, msg: string) => z.union([z.number(), z.string()]).nullish().transform((v, c) => {
  if (v === null || v === undefined || String(v).trim() === "") return null;
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) { c.addIssue({ code: "custom", message: msg }); return z.NEVER; }
  return n;
});
export const renovationSchema = z.object({
  title: reqText(200),
  need: reqText(4000),
  scope: optText(20000),
  limits: optText(8000),
  memorial: optText(50000),
  recommendationIds: z.array(uuid).max(200).default([]),
});
export const renovationPhaseSchema = z.object({
  phase: z.enum(["PLANNING", "CONTRACTING", "IN_PROGRESS", "CANCELLED"], { errorMap: () => ({ message: "Fase inválida." }) }),
  reason: optText(2000),
});
export const renovationResponsibleSchema = z.object({
  responsibleId: uuid,
  role: z.enum(["DESIGNER", "EXECUTOR", "SUPERVISOR", "OTHER"], { errorMap: () => ({ message: "Selecione a função." }) }),
  roleDetail: optText(200),
  documentKind: z.enum(["ART", "RRT", "TRT"], { errorMap: () => ({ message: "Selecione ART, RRT ou TRT." }) }),
  documentNumber: reqText(60),
  documentId: optUuid11,
});
export const renovationDocumentSchema = z.object({
  documentId: uuid,
  purpose: z.enum(["PROJECT", "DELIVERY", "OTHER"], { errorMap: () => ({ message: "Selecione a finalidade." }) }),
  note: optText(1000),
});
export const renovationProposalSchema = z.object({
  supplier: reqText(200),
  technicalSummary: reqText(8000),
  technicalScore: optInt(0, 10, "Nota de 0 a 10."),
  price: money.refine((v) => v !== null, "Informe o preço."),
  durationDays: int(1, 3650, "Prazo em dias (1 a 3650)."),
  paymentTerms: optText(1000),
  warrantyMonths: optInt(0, 600, "Garantia em meses (0 a 600)."),
  validUntil: optIsoDate,
  documentId: optUuid11,
});
export const proposalSelectSchema = z.object({ selectionReason: reqText(2000) });
export const renovationStageSchema = z.object({
  name: reqText(200),
  plannedStart: isoDate,
  plannedEnd: isoDate,
  weight: z.union([z.number(), z.string()]).optional().transform((v, c) => {
    if (v === undefined || String(v).trim() === "") return 1;
    const n = Number(String(v).replace(",", "."));
    if (!Number.isFinite(n) || n <= 0 || n > 1000) { c.addIssue({ code: "custom", message: "Peso maior que zero." }); return z.NEVER; }
    return n;
  }),
  sortOrder: optInt(0, 10000, "Ordem inválida.").transform((v) => v ?? 0),
}).refine((v) => v.plannedEnd >= v.plannedStart, { path: ["plannedEnd"], message: "O término deve ser igual ou posterior ao início." });
export const renovationBudgetSchema = z.object({
  description: reqText(500),
  stageId: optUuid11,
  estimatedCost: money,
  contractedCost: money,
}).refine((v) => v.estimatedCost !== null || v.contractedCost !== null, { path: ["estimatedCost"], message: "Informe o custo estimado ou o contratado." });
export const renovationProgressSchema = z.object({
  reportedOn: isoDate,
  progressPct: int(0, 100, "Avanço de 0 a 100%."),
  notes: reqText(4000),
});
export const renovationAcceptSchema = z.object({
  acceptedAt: isoDate,
  acceptedByName: reqText(200),
  acceptedByRole: optText(200),
  acceptanceNotes: optText(4000),
});
