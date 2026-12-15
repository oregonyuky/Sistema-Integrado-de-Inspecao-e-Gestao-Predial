import { route, body } from "@/server/http";
import { saveProposal } from "@/server/services/renovations";

export const POST = route<{ id: string }>(async (req, ctx, { id }) => saveProposal(ctx, id, null, await body(req)));
