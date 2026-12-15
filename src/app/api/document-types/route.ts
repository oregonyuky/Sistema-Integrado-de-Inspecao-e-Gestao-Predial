import { route, body, optBody, query } from "@/server/http";
import { listDocumentTypes, createDocumentType } from "@/server/services/documents";

export const GET = route(async (req, ctx) => listDocumentTypes(ctx, query(req)));
export const POST = route(async (req, ctx) => createDocumentType(ctx, await body(req)), { status: 201 });
