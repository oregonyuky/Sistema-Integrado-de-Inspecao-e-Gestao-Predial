import { route, query } from "@/server/http";
import { listConflicts } from "@/server/services/field-sync";

export const GET = route<{ id: string }>(async (req, ctx, { id }) => listConflicts(ctx, id, query(req).all === "1"));
