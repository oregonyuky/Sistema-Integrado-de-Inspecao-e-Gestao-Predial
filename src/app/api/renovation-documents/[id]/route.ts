import { route } from "@/server/http";
import { unlinkRenovationDocument } from "@/server/services/renovations";

export const DELETE = route<{ id: string }>(async (_req, ctx, { id }) => unlinkRenovationDocument(ctx, id));
