import { route, body } from "@/server/http";
import { addOccurrenceDocument } from "@/server/services/occurrences";

export const POST = route<{ id: string }>(async (req, ctx, { id }) => addOccurrenceDocument(ctx, id, await body(req)), { status: 201 });
