import { route, body, optBody, query } from "@/server/http";
import { listAnamnesis, createAnamnesis } from "@/server/services/anamnesis";

export const GET = route<{ id: string }>(async (req, ctx, { id }) => listAnamnesis(ctx, id, query(req)));
export const POST = route<{ id: string }>(async (req, ctx, { id }) => createAnamnesis(ctx, id, await body(req)), { status: 201 });
