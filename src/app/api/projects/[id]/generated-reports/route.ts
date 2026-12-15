import { route, body } from "@/server/http";
import { generateReport, listGeneratedReports } from "@/server/services/exports";

export const runtime = "nodejs";
export const GET = route<{ id: string }>(async (_req, ctx, { id }) => listGeneratedReports(ctx, id));
/** RF-161/RF-162/RF-168: emite uma nova versão (PDF e DOCX) do relatório técnico ou gerencial. */
export const POST = route<{ id: string }>(async (req, ctx, { id }) => generateReport(ctx, id, await body(req)), { status: 201 });
