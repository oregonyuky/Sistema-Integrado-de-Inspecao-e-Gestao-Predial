import { route, body } from "@/server/http";
import { addReinspection } from "@/server/services/actions";

export const POST = route<{ id: string }>(async (req, ctx, { id }) => addReinspection(ctx, id, await body(req)), { status: 201 });
