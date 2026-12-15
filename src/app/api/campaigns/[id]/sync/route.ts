import { route, body } from "@/server/http";
import { syncOps } from "@/server/services/field-sync";

/** RF-050: lote de operações registradas no aparelho. */
export const POST = route<{ id: string }>(async (req, ctx, { id }) => syncOps(ctx, id, await body(req)));
