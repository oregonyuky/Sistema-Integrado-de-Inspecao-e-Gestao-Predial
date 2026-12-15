import { route } from "@/server/http";
import { setMethodologyStatus } from "@/server/services/priorities";

export const POST = route<{ id: string }>(async (_req, ctx, { id }) => setMethodologyStatus(ctx, id, "INACTIVE"));
