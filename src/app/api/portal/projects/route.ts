import { route } from "@/server/http";
import { portalProjects } from "@/server/services/portal";

export const GET = route(async (_req, ctx) => portalProjects(ctx));
