import { route, body, optBody, query } from "@/server/http";
import { listInterventions, createIntervention } from "@/server/services/interventions";

export const GET = route<{ id: string }>(async (req, ctx, { id }) => listInterventions(ctx, id, query(req)));
export const POST = route<{ id: string }>(async (req, ctx, { id }) => createIntervention(ctx, id, await body(req)), { status: 201 });
