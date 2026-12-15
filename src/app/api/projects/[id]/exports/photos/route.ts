import { route, query } from "@/server/http";
import { download } from "@/server/download";
import { exportPhotos } from "@/server/services/exports";

export const runtime = "nodejs";
/** RF-163: fotos organizadas por ocorrência (zip, ?campaignId=). */
export const GET = route<{ id: string }>(async (req, ctx, { id }) => download(await exportPhotos(ctx, id, query(req))));
