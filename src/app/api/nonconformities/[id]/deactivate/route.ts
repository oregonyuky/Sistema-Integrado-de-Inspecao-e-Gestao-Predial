import { route } from "@/server/http";
import { setNonConformityStatus } from "@/server/services/occurrences";

export const POST = route<{ id: string }>(async (_req, ctx, { id }) => setNonConformityStatus(ctx, id, "INACTIVE"));
