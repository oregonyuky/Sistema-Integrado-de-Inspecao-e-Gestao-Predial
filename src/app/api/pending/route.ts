import { route } from "@/server/http";
import { myPending } from "@/server/services/users";

export const GET = route(async (_req, ctx) => myPending(ctx));
