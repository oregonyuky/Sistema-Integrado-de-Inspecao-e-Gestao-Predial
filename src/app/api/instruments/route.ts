import { route, body, query } from "@/server/http";
import { createInstrument, listInstruments } from "@/server/services/campaigns";

export const GET = route(async (req, ctx) => listInstruments(ctx, query(req)));
export const POST = route(async (req, ctx) => createInstrument(ctx, await body(req)), { status: 201 });
