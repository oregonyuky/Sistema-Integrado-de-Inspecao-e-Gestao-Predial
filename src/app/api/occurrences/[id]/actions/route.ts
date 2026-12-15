import { route } from "@/server/http";
import { actionsOfOccurrence } from "@/server/services/actions";

export const GET = route<{ id: string }>(async (_req, ctx, { id }) => actionsOfOccurrence(ctx, id));
