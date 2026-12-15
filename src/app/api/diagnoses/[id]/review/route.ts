import { route, body } from "@/server/http";
import { reviewDiagnosis } from "@/server/services/occurrences";

/** RF-068: aprovação ou devolução por revisor técnico autorizado. */
export const POST = route<{ id: string }>(async (req, ctx, { id }) => reviewDiagnosis(ctx, id, await body(req)));
