import { route } from "@/server/http";
import { occurrenceHistory } from "@/server/services/occurrences";

export const GET = route<{ id: string }>(async (_req, ctx, { id }) => occurrenceHistory(ctx, id));
