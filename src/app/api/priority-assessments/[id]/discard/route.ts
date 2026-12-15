import { route } from "@/server/http";
import { discardAssessment } from "@/server/services/priorities";

export const POST = route<{ id: string }>(async (_req, ctx, { id }) => discardAssessment(ctx, id));
