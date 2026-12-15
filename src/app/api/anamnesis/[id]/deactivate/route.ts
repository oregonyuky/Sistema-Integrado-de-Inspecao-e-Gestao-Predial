import { route, body, optBody, query } from "@/server/http";
import { setAnamnesisStatus } from "@/server/services/anamnesis";

export const POST = route<{ id: string }>(async (_req, ctx, { id }) => setAnamnesisStatus(ctx, id, "INACTIVE"));
