import { route, body } from "@/server/http";
import { db } from "@/server/db";
import { notFound } from "@/server/errors";
import { saveProposal } from "@/server/services/renovations";

export const PUT = route<{ id: string }>(async (req, ctx, { id }) => {
  const p = await db.renovationProposal.findFirst({ where: { id, organizationId: ctx.organizationId }, select: { renovationId: true } });
  if (!p) throw notFound("Proposta");
  return saveProposal(ctx, p.renovationId, id, await body(req));
});
