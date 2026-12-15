import { route } from "@/server/http";
import { validateAssessment } from "@/server/services/priorities";

/** RF-070: bloqueada sem justificativa. */
export const POST = route<{ id: string }>(async (_req, ctx, { id }) => validateAssessment(ctx, id));
