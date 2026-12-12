import { route, body, optBody, query } from "@/server/http";
import { setInterventionStatus } from "@/server/services/interventions";

export const POST = route<{ id: string }>(async (_req, ctx, { id }) => setInterventionStatus(ctx, id, "INACTIVE"));
