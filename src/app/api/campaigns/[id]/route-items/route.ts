import { route } from "@/server/http";
import { generateRoute } from "@/server/services/campaigns";

/** RF-033: gera ou atualiza o roteiro a partir do escopo (áreas e sistemas). */
export const POST = route<{ id: string }>(async (_req, ctx, { id }) => generateRoute(ctx, id));
