import { route, query } from "@/server/http";
import { download } from "@/server/download";
import { importTemplate } from "@/server/services/imports";

export const runtime = "nodejs";
export const GET = route<{ id: string; kind: string }>(async (req, _ctx, { kind }) => download(await importTemplate(kind, query(req).format ?? "csv")));
