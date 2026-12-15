import { route, body } from "@/server/http";
import { saveScenario } from "@/server/services/occurrences";

export const POST = route<{ id: string }>(async (req, ctx, { id }) => saveScenario(ctx, id, null, await body(req)), { status: 201 });
