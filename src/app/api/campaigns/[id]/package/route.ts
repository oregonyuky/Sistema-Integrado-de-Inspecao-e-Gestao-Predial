import { route } from "@/server/http";
import { campaignPackage } from "@/server/services/field-sync";

/** RF-049: tudo o que o aparelho precisa para trabalhar sem conexão. */
export const GET = route<{ id: string }>(async (_req, ctx, { id }) => campaignPackage(ctx, id));
