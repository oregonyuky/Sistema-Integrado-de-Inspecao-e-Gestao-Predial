import { route, body } from "@/server/http";
import { createCampaign, listCampaigns } from "@/server/services/campaigns";

export const GET = route<{ id: string }>(async (_req, ctx, { id }) => listCampaigns(ctx, id));
export const POST = route<{ id: string }>(async (req, ctx, { id }) => createCampaign(ctx, id, await body(req)), { status: 201 });
