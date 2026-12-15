import { route, optBody } from "@/server/http";
import { decidePublication } from "@/server/services/users";

export const POST = route<{ id: string }>(async (req, ctx, { id }) => decidePublication(ctx, id, "approve", await optBody(req)));
