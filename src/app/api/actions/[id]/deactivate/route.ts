import { route } from "@/server/http";
import { setActionRecordStatus } from "@/server/services/actions";

export const POST = route<{ id: string }>(async (_req, ctx, { id }) => setActionRecordStatus(ctx, id, "INACTIVE"));
