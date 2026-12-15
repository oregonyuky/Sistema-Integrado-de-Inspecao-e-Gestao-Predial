import { route, body, optBody, query } from "@/server/http";
import { updateAnamnesis } from "@/server/services/anamnesis";

export const PUT = route<{ id: string }>(async (req, ctx, { id }) => updateAnamnesis(ctx, id, await body(req)));
