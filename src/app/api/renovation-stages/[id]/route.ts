import { route, body } from "@/server/http";
import { db } from "@/server/db";
import { notFound } from "@/server/errors";
import { deleteStage, saveStage } from "@/server/services/renovations";

export const PUT = route<{ id: string }>(async (req, ctx, { id }) => {
  const s = await db.renovationStage.findFirst({ where: { id, organizationId: ctx.organizationId }, select: { renovationId: true } });
  if (!s) throw notFound("Etapa");
  return saveStage(ctx, s.renovationId, id, await body(req));
});
export const DELETE = route<{ id: string }>(async (_req, ctx, { id }) => deleteStage(ctx, id));
