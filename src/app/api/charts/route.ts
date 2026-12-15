import { route } from "@/server/http";
import { portfolioCharts } from "@/server/services/charts";

/** Gráficos da carteira de empreendimentos. */
export const GET = route(async (_req, ctx) => portfolioCharts(ctx));
