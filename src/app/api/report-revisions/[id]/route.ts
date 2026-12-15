import { route, body } from "@/server/http";
import { updateRevision } from "@/server/services/reports";

export const PUT = route<{ id: string }>(async (req, ctx, { id }) => updateRevision(ctx, id, await body(req)));
