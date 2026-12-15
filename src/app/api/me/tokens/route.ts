import { route, body } from "@/server/http";
import { createToken, listTokens } from "@/server/services/api-tokens";

export const GET = route(async (_req, ctx) => listTokens(ctx));
/** RF-165: cria uma chave de API (a chave só aparece nesta resposta). */
export const POST = route(async (req, ctx) => createToken(ctx, await body(req)), { status: 201 });
