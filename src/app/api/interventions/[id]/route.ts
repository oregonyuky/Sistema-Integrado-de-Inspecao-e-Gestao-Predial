import { route, body, optBody, query } from "@/server/http";
import { getIntervention, updateIntervention } from "@/server/services/interventions";

export const GET = route<{ id: string }>(async (_req, ctx, { id }) => getIntervention(ctx, id));
export const PUT = route<{ id: string }>(async (req, ctx, { id }) => updateIntervention(ctx, id, await body(req)));
