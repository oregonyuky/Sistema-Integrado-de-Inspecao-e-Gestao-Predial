import { route, body } from "@/server/http";
import { createAssessment } from "@/server/services/priorities";

export const POST = route<{ id: string }>(async (req, ctx, { id }) => createAssessment(ctx, id, await body(req)), { status: 201 });
