import { route } from "@/server/http";
import { submitDiagnosis } from "@/server/services/occurrences";

export const POST = route<{ id: string }>(async (_req, ctx, { id }) => submitDiagnosis(ctx, id));
