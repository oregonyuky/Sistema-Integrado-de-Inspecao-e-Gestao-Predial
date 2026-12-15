import { route, body, optBody, query } from "@/server/http";
import { setRequirementRecordStatus } from "@/server/services/documents";

export const POST = route<{ id: string }>(async (_req, ctx, { id }) => setRequirementRecordStatus(ctx, id, "INACTIVE"));
