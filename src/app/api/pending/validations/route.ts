import { route } from "@/server/http";
import { validationQueue } from "@/server/services/users";

export const GET = route(async (_req, ctx) => validationQueue(ctx));
