import { route, body, optBody, query } from "@/server/http";
import { setPhotoStatus } from "@/server/services/component-tech";

export const POST = route<{ id: string }>(async (_req, ctx, { id }) => setPhotoStatus(ctx, id, "INACTIVE"));
