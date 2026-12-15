import { route, body } from "@/server/http";
import { saveStage } from "@/server/services/renovations";

export const POST = route<{ id: string }>(async (req, ctx, { id }) => saveStage(ctx, id, null, await body(req)));
