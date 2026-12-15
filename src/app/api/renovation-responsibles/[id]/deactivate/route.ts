import { route } from "@/server/http";
import { setRenovationResponsibleStatus } from "@/server/services/renovations";

export const POST = route<{ id: string }>(async (_req, ctx, { id }) => setRenovationResponsibleStatus(ctx, id, "INACTIVE"));
