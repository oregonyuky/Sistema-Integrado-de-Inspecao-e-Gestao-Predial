import { route, body } from "@/server/http";
import { db } from "@/server/db";
import { notFound } from "@/server/errors";
import { deleteBudgetItem, saveBudgetItem } from "@/server/services/renovations";

export const PUT = route<{ id: string }>(async (req, ctx, { id }) => {
  const b = await db.renovationBudgetItem.findFirst({ where: { id, organizationId: ctx.organizationId }, select: { renovationId: true } });
  if (!b) throw notFound("Item do orçamento");
  return saveBudgetItem(ctx, b.renovationId, id, await body(req));
});
export const DELETE = route<{ id: string }>(async (_req, ctx, { id }) => deleteBudgetItem(ctx, id));
