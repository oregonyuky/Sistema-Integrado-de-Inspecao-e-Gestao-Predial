import { route, body } from "@/server/http";
import { getOccurrence, updateOccurrenceAnalysis } from "@/server/services/occurrences";

export const GET = route<{ id: string }>(async (_req, ctx, { id }) => getOccurrence(ctx, id));
/** RF-055 a RF-063: análise da ocorrência. Só os campos enviados são alterados. */
export const PUT = route<{ id: string }>(async (req, ctx, { id }) => updateOccurrenceAnalysis(ctx, id, await body(req)));
