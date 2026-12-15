import { route, body } from "@/server/http";
import { updateDiagnosis } from "@/server/services/occurrences";

export const PUT = route<{ id: string }>(async (req, ctx, { id }) => updateDiagnosis(ctx, id, await body(req)));
