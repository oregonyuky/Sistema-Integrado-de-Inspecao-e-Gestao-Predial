import { route } from "@/server/http";
import { setEvidenceStatus } from "@/server/services/actions";

export const POST = route<{ id: string }>(async (_req, ctx, { id }) => setEvidenceStatus(ctx, id, "INACTIVE"));
