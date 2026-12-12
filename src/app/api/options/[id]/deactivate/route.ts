import { route, body, optBody, query } from "@/server/http";
import { setOptionStatus } from "@/server/services/options";

export const POST = route<{ id: string }>(async (_req, ctx, { id }) => setOptionStatus(ctx, id, "INACTIVE"));
