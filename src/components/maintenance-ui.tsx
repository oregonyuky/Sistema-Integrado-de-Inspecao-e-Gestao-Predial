"use client";
import type { Field } from "./FormModal";
import { frequencyUnitLabels, maintenanceTypeLabels } from "@/lib/maintenance";
import { opts } from "@/ui/kit";

export type Activity = {
  id: string; publicCode: string; title: string; maintenanceType: keyof typeof maintenanceTypeLabels; target: "SYSTEM" | "COMPONENT"; system: { id: string; name: string } | null;
  component: { id: string; publicCode: string; name: string } | null; frequencyUnit: keyof typeof frequencyUnitLabels; frequencyValue: number | null; frequency: string; periodicityBasis: string;
  firstDueDate: string; procedure: string; verification: string; responsible: { id: string; name: string }; referenceNotes: string | null;
  documents: { id: string; title: string; type: string }[]; norms: { id: string; label: string }[]; materials: string | null; equipment: string | null; labor: string | null;
  estimatedCost: number | null; costBasis: string | null; status: "ACTIVE" | "INACTIVE";
};
export type MaintOpts = { systems: { id: string; name: string }[]; components: { id: string; publicCode: string; name: string }[]; documents: { id: string; title: string; type: string }[]; norms: { id: string; label: string }[]; campaigns: { id: string; code: string; title: string }[]; interventions: { id: string; name: string }[] };

export const brl = (n: number | null) => (n === null ? "—" : n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));

export function activityFields(o: MaintOpts | undefined, resps: { id: string; name: string }[]): Field[] {
  return [
    { name: "title", label: "Atividade", required: true, maxLength: 200, span: 8 },
    { name: "maintenanceType", label: "Tipo de manutenção", kind: "select", required: true, options: opts(maintenanceTypeLabels), span: 4 },
    { name: "target", label: "Aplica-se a", kind: "select", required: true, options: [["SYSTEM", "Sistema"], ["COMPONENT", "Componente"]], span: 4 },
    { name: "systemId", label: "Sistema (se por sistema)", kind: "select", options: (o?.systems ?? []).map((s) => [s.id, s.name]), span: 4 },
    { name: "componentId", label: "Componente (se por componente)", kind: "select", options: (o?.components ?? []).map((c) => [c.id, `${c.publicCode} ${c.name}`]), span: 4 },
    { name: "frequencyUnit", label: "Periodicidade", kind: "select", required: true, options: opts(frequencyUnitLabels), span: 4 },
    { name: "frequencyValue", label: "A cada (número)", span: 4, hint: "Vazio quando é uma vez só." },
    { name: "firstDueDate", label: "Primeira data prevista", kind: "date", required: true, span: 4 },
    { name: "periodicityBasis", label: "Referência da periodicidade (norma, manual, projeto)", required: true, maxLength: 1000 },
    { name: "procedure", label: "Procedimento", kind: "area", required: true, maxLength: 8000, span: 6 },
    { name: "verification", label: "Forma de verificação", kind: "area", required: true, maxLength: 4000, span: 6 },
    { name: "responsibleId", label: "Equipe ou empresa responsável", kind: "select", required: true, options: resps.map((r) => [r.id, r.name]) },
    { name: "estimatedCost", label: "Custo estimado por execução (R$)", span: 6 },
    { name: "costBasis", label: "Base do custo", span: 6, maxLength: 1000 },
    { name: "materials", label: "Materiais", kind: "area", maxLength: 4000, span: 4 },
    { name: "equipment", label: "Equipamentos", kind: "area", maxLength: 4000, span: 4 },
    { name: "labor", label: "Mão de obra", kind: "area", maxLength: 4000, span: 4 },
    { name: "documentIds", label: "Manuais e projetos do empreendimento", kind: "multi", options: (o?.documents ?? []).map((d) => [d.id, `${d.title} (${d.type})`]), span: 6 },
    { name: "normSectionIds", label: "Normas (biblioteca)", kind: "multi", options: (o?.norms ?? []).map((n) => [n.id, n.label]), span: 6 },
    { name: "referenceNotes", label: "Outras referências", kind: "area", maxLength: 4000 },
  ];
}
export const activityValues = (a?: Activity): Record<string, string | boolean | string[]> => ({
  title: a?.title ?? "", maintenanceType: a?.maintenanceType ?? "", target: a?.target ?? "COMPONENT", systemId: a?.system?.id ?? "", componentId: a?.component?.id ?? "",
  frequencyUnit: a?.frequencyUnit ?? "MONTHS", frequencyValue: a?.frequencyValue ? String(a.frequencyValue) : "", firstDueDate: a?.firstDueDate ?? "", periodicityBasis: a?.periodicityBasis ?? "",
  procedure: a?.procedure ?? "", verification: a?.verification ?? "", responsibleId: a?.responsible.id ?? "", estimatedCost: a?.estimatedCost !== null && a?.estimatedCost !== undefined ? String(a.estimatedCost).replace(".", ",") : "",
  costBasis: a?.costBasis ?? "", materials: a?.materials ?? "", equipment: a?.equipment ?? "", labor: a?.labor ?? "", documentIds: a?.documents.map((d) => d.id) ?? [], normSectionIds: a?.norms.map((n) => n.id) ?? [], referenceNotes: a?.referenceNotes ?? "",
});

