import { route } from "@/server/http";
import { setInstrumentStatus } from "@/server/services/campaigns";

export const POST = route<{ id: string }>(async (_req, ctx, { id }) => setInstrumentStatus(ctx, id, "INACTIVE"));
