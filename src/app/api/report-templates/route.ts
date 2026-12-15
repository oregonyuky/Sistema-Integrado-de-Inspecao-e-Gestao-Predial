import { route } from "@/server/http";
import { listReportTemplates } from "@/server/services/reports";

export const GET = route(async (_req, ctx) => listReportTemplates(ctx));
