import { route, body } from "@/server/http";
import { selectProposal } from "@/server/services/renovations";

export const POST = route<{ id: string }>(async (req, ctx, { id }) => selectProposal(ctx, id, await body(req)));
