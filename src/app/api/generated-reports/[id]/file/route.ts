import { route, query } from "@/server/http";
import { download } from "@/server/download";
import { generatedReportFile } from "@/server/services/exports";

export const runtime = "nodejs";
export const GET = route<{ id: string }>(async (req, ctx, { id }) => download(await generatedReportFile(ctx, id, query(req).format ?? "pdf")));
