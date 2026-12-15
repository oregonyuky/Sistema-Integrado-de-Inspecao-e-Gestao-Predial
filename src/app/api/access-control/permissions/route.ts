import { route, body } from "@/server/http";
import { permissionMatrix, setPermission } from "@/server/services/users";

export const GET = route(async (_req, ctx) => permissionMatrix(ctx));
export const PUT = route(async (req, ctx) => setPermission(ctx, await body(req)));
