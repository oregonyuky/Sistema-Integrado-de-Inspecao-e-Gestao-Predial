import { route, body, optBody, query } from "@/server/http";
import { listOptions, createOption } from "@/server/services/options";

export const GET = route(async (req, ctx) => { const q = query(req); return listOptions(ctx, q.list, q); });
export const POST = route(async (req, ctx) => { const b = (await body(req)) as Record<string, unknown>; return createOption(ctx, b?.list, b); }, { status: 201 });
