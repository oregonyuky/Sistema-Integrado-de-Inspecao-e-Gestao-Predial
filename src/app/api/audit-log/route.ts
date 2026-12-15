import { route, query } from "@/server/http";
import { auditLog } from "@/server/services/users";

export const GET = route(async (req, ctx) => auditLog(ctx, query(req)));
