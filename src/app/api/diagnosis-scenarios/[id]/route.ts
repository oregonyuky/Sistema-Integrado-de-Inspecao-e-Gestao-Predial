import { route, body } from "@/server/http";
import { db } from "@/server/db";
import { notFound } from "@/server/errors";
import { deleteScenario, saveScenario } from "@/server/services/occurrences";
import { ensureUuid } from "@/server/services/common";

export const PUT = route<{ id: string }>(async (req, ctx, { id }) => {
  ensureUuid(id, "Cenário");
  const x = await db.diagnosisScenario.findFirst({ where: { id, organizationId: ctx.organizationId } });
  if (!x) throw notFound("Cenário");
  return saveScenario(ctx, x.diagnosisId, id, await body(req));
});
export const DELETE = route<{ id: string }>(async (_req, ctx, { id }) => deleteScenario(ctx, id));
