import { route } from "@/server/http";
import { listMyCampaigns } from "@/server/services/campaigns";

export const GET = route(async (_req, ctx) => listMyCampaigns(ctx));
