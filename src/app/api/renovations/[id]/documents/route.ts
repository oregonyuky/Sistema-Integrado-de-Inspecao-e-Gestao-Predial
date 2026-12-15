import { route, body } from "@/server/http";
import { linkRenovationDocument } from "@/server/services/renovations";

export const POST = route<{ id: string }>(async (req, ctx, { id }) => linkRenovationDocument(ctx, id, await body(req)));
