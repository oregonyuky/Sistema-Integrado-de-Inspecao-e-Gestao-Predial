import { route, body } from "@/server/http";
import { createTemplateVersion } from "@/server/services/reports";

export const POST = route<{ id: string }>(async (req, ctx, { id }) => createTemplateVersion(ctx, id, await body(req)), { status: 201 });
