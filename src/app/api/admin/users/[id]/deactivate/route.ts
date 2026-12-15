import { route } from "@/server/http";
import { adminSetUserStatus } from "@/server/services/occurrences";

export const POST = route<{ id: string }>(async (_req, ctx, { id }) => adminSetUserStatus(ctx, id, "INACTIVE"));
