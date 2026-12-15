import { route, body } from "@/server/http";
import { updateAssessment } from "@/server/services/priorities";

export const PUT = route<{ id: string }>(async (req, ctx, { id }) => updateAssessment(ctx, id, await body(req)));
