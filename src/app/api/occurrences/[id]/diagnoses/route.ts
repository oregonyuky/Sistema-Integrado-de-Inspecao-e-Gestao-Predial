import { route, optBody } from "@/server/http";
import { createDiagnosis } from "@/server/services/occurrences";

export const POST = route<{ id: string }>(async (req, ctx, { id }) => createDiagnosis(ctx, id, await optBody(req)), { status: 201 });
