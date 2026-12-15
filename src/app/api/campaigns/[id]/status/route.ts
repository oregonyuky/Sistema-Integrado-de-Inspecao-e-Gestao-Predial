import { route, body } from "@/server/http";
import { setCampaignStatus } from "@/server/services/campaigns";

export const POST = route<{ id: string }>(async (req, ctx, { id }) => setCampaignStatus(ctx, id, await body(req)));
