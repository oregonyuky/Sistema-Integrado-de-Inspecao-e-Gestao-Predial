import { route, body } from "@/server/http";
import { saveMethodology } from "@/server/services/priorities";

export const PUT = route<{ id: string }>(async (req, ctx, { id }) => saveMethodology(ctx, id, await body(req)));
