import { route, query } from "@/server/http";
import { dashboard } from "@/server/services/dashboard";

export const GET = route(async (req, ctx) => dashboard(ctx, query(req)));
