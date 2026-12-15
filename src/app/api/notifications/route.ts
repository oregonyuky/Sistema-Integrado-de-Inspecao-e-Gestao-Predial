import { route, query } from "@/server/http";
import { listNotifications } from "@/server/services/users";

export const GET = route(async (req, ctx) => listNotifications(ctx, query(req).unread === "1"));
