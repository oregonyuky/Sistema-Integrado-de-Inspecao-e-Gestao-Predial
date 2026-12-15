import { route, body, query } from "@/server/http";
import { listMethodologies, saveMethodology } from "@/server/services/priorities";

export const GET = route(async (req, ctx) => listMethodologies(ctx, query(req).status === "ALL"));
export const POST = route(async (req, ctx) => saveMethodology(ctx, null, await body(req)), { status: 201 });
