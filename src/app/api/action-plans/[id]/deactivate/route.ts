import { route } from "@/server/http";
import { setPlanStatus } from "@/server/services/actions";

export const POST = route<{ id: string }>(async (_req, ctx, { id }) => setPlanStatus(ctx, id, "INACTIVE"));
