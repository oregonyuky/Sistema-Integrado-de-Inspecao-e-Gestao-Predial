import { route, body, query } from "@/server/http";
import { listPublications, requestPublication } from "@/server/services/users";

export const GET = route(async (req, ctx) => listPublications(ctx, query(req)));
export const POST = route(async (req, ctx) => requestPublication(ctx, await body(req)), { status: 201 });
