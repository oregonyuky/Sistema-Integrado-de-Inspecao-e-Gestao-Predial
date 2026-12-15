import { route } from "@/server/http";
import { immediateRisks } from "@/server/services/priorities";

export const GET = route<{ id: string }>(async (_req, ctx, { id }) => immediateRisks(ctx, id));
