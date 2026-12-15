import { route, query } from "@/server/http";
import { compareCampaigns } from "@/server/services/occurrences";

export const GET = route<{ id: string }>(async (req, ctx, { id }) => compareCampaigns(ctx, id, query(req)));
