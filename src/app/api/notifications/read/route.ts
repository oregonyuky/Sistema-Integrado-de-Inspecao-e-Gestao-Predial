import { route, optBody } from "@/server/http";
import { markNotificationsRead } from "@/server/services/users";

export const POST = route(async (req, ctx) => {
  const b = await optBody(req);
  const ids = Array.isArray(b.ids) ? b.ids.filter((x): x is string => typeof x === "string").slice(0, 500) : "ALL";
  return markNotificationsRead(ctx, ids);
});
