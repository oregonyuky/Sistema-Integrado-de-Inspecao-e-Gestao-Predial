import { route, body, optBody, query } from "@/server/http";
import { setTypeFieldStatus } from "@/server/services/component-tech";

export const POST = route<{ id: string }>(async (_req, ctx, { id }) => setTypeFieldStatus(ctx, id, "INACTIVE"));
