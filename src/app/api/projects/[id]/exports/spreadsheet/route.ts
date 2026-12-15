import { route, query } from "@/server/http";
import { download } from "@/server/download";
import { exportSpreadsheet } from "@/server/services/exports";

export const runtime = "nodejs";
/** RF-160: planilha Excel (?campaignId=) com ocorrências, ações, componentes e indicadores autorizados. */
export const GET = route<{ id: string }>(async (req, ctx, { id }) => download(await exportSpreadsheet(ctx, id, query(req))));
