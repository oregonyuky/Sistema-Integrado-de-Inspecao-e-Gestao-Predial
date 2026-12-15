import { route, body } from "@/server/http";
import { getCampaign, updateCampaign } from "@/server/services/campaigns";

export const GET = route<{ id: string }>(async (_req, ctx, { id }) => getCampaign(ctx, id));
export const PUT = route<{ id: string }>(async (req, ctx, { id }) => updateCampaign(ctx, id, await body(req)));
