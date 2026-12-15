import { route, query } from "@/server/http";
import { projectCharts } from "@/server/services/charts";

/** Dados dos gráficos do empreendimento (?campaignId=). */
export const GET = route<{ id: string }>(async (req, ctx, { id }) => projectCharts(ctx, id, query(req)));
