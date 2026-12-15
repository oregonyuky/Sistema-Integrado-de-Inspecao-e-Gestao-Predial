import { route, body } from "@/server/http";
import { adminCreateUser, adminListUsers } from "@/server/services/occurrences";

export const GET = route(async (_req, ctx) => adminListUsers(ctx));
export const POST = route(async (req, ctx) => adminCreateUser(ctx, await body(req)), { status: 201 });
