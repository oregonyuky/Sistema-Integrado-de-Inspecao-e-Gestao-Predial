import { route, query } from "@/server/http";
import { publicationState } from "@/server/services/users";

export const GET = route(async (req, ctx) => publicationState(ctx, query(req).type ?? "", query(req).id ?? ""));
