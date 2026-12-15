import { route } from "@/server/http";
import { requestValidation } from "@/server/services/actions";

export const POST = route<{ id: string }>(async (_req, ctx, { id }) => requestValidation(ctx, id));
