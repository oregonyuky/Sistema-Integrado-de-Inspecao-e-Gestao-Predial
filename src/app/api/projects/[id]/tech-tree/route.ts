import { route, body, optBody, query } from "@/server/http";
import { getTechTree } from "@/server/services/tech-tree";

export const GET = route<{ id: string }>(async (_req, ctx, { id }) => getTechTree(ctx, id));
