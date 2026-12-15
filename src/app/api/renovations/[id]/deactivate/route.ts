import { route } from "@/server/http";
import { setRenovationStatus } from "@/server/services/renovations";

export const POST = route<{ id: string }>(async (_req, ctx, { id }) => setRenovationStatus(ctx, id, "INACTIVE"));
