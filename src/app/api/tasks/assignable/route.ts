import { route, query } from "@/server/http";
import { invalid } from "@/server/errors";
import { assignableUsers } from "@/server/services/users";

export const GET = route(async (req, ctx) => {
  const q = query(req);
  if (!q.projectId) throw invalid("Informe o empreendimento.");
  return assignableUsers(ctx, q.projectId, q.kind ?? "OTHER");
});
