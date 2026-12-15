import { route, body, query } from "@/server/http";
import { addComment, commentsOf } from "@/server/services/portal";

export const GET = route(async (req, ctx) => commentsOf(ctx, query(req).type ?? "", query(req).id ?? ""));
export const POST = route(async (req, ctx) => addComment(ctx, await body(req)), { status: 201 });
