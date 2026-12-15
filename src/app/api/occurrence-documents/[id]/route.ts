import { route } from "@/server/http";
import { removeOccurrenceDocument } from "@/server/services/occurrences";

export const DELETE = route<{ id: string }>(async (_req, ctx, { id }) => removeOccurrenceDocument(ctx, id));
