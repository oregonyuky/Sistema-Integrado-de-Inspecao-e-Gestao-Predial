import { route } from "@/server/http";
import { listUsers } from "@/server/services/campaigns";

/** Usuários ativos da organização (para compor a equipe da campanha). */
export const GET = route(async (_req, ctx) => listUsers(ctx));
