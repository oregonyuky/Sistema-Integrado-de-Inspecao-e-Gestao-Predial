import { route, body, optBody, query } from "@/server/http";
import { listTypeFields, createTypeField } from "@/server/services/component-tech";

export const GET = route<{ id: string }>(async (req, ctx, { id }) => listTypeFields(ctx, id, query(req)));
export const POST = route<{ id: string }>(async (req, ctx, { id }) => createTypeField(ctx, id, await body(req)), { status: 201 });
