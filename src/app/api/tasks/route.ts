import { route, body, query } from "@/server/http";
import { createTask, listTasks } from "@/server/services/users";

export const GET = route(async (req, ctx) => listTasks(ctx, query(req)));
export const POST = route(async (req, ctx) => createTask(ctx, await body(req)), { status: 201 });
