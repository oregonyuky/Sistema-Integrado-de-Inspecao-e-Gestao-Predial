import { route, body } from "@/server/http";
import { addSafetyCommunication } from "@/server/services/priorities";

export const POST = route<{ id: string }>(async (req, ctx, { id }) => addSafetyCommunication(ctx, id, await body(req)), { status: 201 });
