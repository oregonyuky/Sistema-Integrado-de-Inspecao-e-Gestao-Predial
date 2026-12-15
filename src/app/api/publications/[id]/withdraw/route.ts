import { route, optBody } from "@/server/http";
import { withdrawPublication } from "@/server/services/users";

export const POST = route<{ id: string }>(async (req, ctx, { id }) => withdrawPublication(ctx, id, await optBody(req)));
