import { route } from "@/server/http";
import { download } from "@/server/download";
import { portalSpreadsheet } from "@/server/services/exports";

export const runtime = "nodejs";
/** RF-160 no portal: planilha só com ocorrências e ações publicadas. */
export const GET = route<{ id: string }>(async (_req, ctx, { id }) => download(await portalSpreadsheet(ctx, id)));
