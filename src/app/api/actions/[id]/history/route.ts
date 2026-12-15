import { route } from "@/server/http";
import { actionHistory } from "@/server/services/actions";

export const GET = route<{ id: string }>(async (_req, ctx, { id }) => actionHistory(ctx, id));
