import { route } from "@/server/http";
import { setProposalStatus } from "@/server/services/renovations";

export const POST = route<{ id: string }>(async (_req, ctx, { id }) => setProposalStatus(ctx, id, "INACTIVE"));
