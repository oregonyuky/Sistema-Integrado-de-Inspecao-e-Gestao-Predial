import { route, body, query } from "@/server/http";
import { createNonConformity, listNonConformities } from "@/server/services/occurrences";

export const GET = route<{ id: string }>(async (req, ctx, { id }) => listNonConformities(ctx, id, query(req).status === "ALL"));
export const POST = route<{ id: string }>(async (req, ctx, { id }) => createNonConformity(ctx, id, await body(req)), { status: 201 });
