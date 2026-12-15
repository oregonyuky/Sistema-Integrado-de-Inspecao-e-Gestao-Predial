import { route } from "@/server/http";
import { revokeToken } from "@/server/services/api-tokens";

export const POST = route<{ id: string }>(async (_req, ctx, { id }) => revokeToken(ctx, id));
