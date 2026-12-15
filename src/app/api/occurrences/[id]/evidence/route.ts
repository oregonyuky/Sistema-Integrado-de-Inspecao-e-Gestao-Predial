import { route, body } from "@/server/http";
import { setEvidence } from "@/server/services/occurrences";

export const POST = route<{ id: string }>(async (req, ctx, { id }) => setEvidence(ctx, id, await body(req)));
