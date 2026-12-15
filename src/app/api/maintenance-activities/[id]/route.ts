import { route, body } from "@/server/http";
import { getActivity, updateActivity } from "@/server/services/maintenance";

export const GET = route<{ id: string }>(async (_req, ctx, { id }) => getActivity(ctx, id));
export const PUT = route<{ id: string }>(async (req, ctx, { id }) => updateActivity(ctx, id, await body(req)));
