import { route } from "@/server/http";
import { versionHistory } from "@/server/services/exports";

/** RF-168: versões de documentos, revisões de laudos e relatórios emitidos. */
export const GET = route<{ id: string }>(async (_req, ctx, { id }) => versionHistory(ctx, id));
