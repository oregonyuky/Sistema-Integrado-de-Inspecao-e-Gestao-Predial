import crypto from "node:crypto";
import { z } from "zod";
import { db } from "../db";
import type { Ctx } from "../context";
import { isAdmin } from "../context";
import { AppError, notFound } from "../errors";
import { audit } from "../audit";
import { reqText } from "../validation";
import { ts } from "../serializers";
import { ensureUuid } from "./common";

/**
 * MOD-15 — RF-165: chaves de acesso à API de integração.
 * A chave é mostrada uma única vez; o banco guarda só o hash SHA-256. Quem usa a chave age como o próprio usuário,
 * com as mesmas permissões e empreendimentos, mas **somente para consulta** (GET).
 */

export const hashToken = (token: string) => crypto.createHash("sha256").update(token).digest("hex");
const MAX_ACTIVE = 10;
const schema = z.object({ name: reqText(100), expiresInDays: z.coerce.number().int().min(1, "Mínimo de 1 dia.").max(730, "Máximo de 730 dias.").nullish().transform((v) => v ?? null) });

const serialize = (t: { id: string; name: string; prefix: string; expiresAt: Date | null; lastUsedAt: Date | null; revokedAt: Date | null; createdAt: Date }) => ({
  id: t.id, name: t.name, prefix: t.prefix, expiresAt: t.expiresAt ? ts(t.expiresAt) : null, lastUsedAt: t.lastUsedAt ? ts(t.lastUsedAt) : null,
  revokedAt: t.revokedAt ? ts(t.revokedAt) : null, createdAt: ts(t.createdAt),
  state: t.revokedAt ? "REVOKED" : t.expiresAt && t.expiresAt < new Date() ? "EXPIRED" : "ACTIVE",
});

export async function listTokens(ctx: Ctx) {
  const rows = await db.apiToken.findMany({ where: { organizationId: ctx.organizationId, userId: ctx.userId }, orderBy: { createdAt: "desc" } });
  return rows.map(serialize);
}

export async function createToken(ctx: Ctx, raw: unknown) {
  const input = schema.parse(raw);
  const active = await db.apiToken.count({ where: { userId: ctx.userId, revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] } });
  if (active >= MAX_ACTIVE) throw new AppError(409, "LIMIT", `Limite de ${MAX_ACTIVE} chaves ativas. Revogue uma antes de criar outra.`);
  const prefix = `siigp_${crypto.randomBytes(4).toString("hex")}`;
  const token = `${prefix}.${crypto.randomBytes(32).toString("base64url")}`;
  const t = await db.$transaction(async (tx) => {
    const t = await tx.apiToken.create({ data: {
      organizationId: ctx.organizationId, userId: ctx.userId, name: input.name, prefix, tokenHash: hashToken(token),
      expiresAt: input.expiresInDays ? new Date(Date.now() + input.expiresInDays * 864e5) : null,
    } });
    await audit(tx, ctx, "api_token", t.id, "CREATE", { name: t.name, prefix, expiresAt: t.expiresAt?.toISOString() ?? null });
    return t;
  });
  return { ...serialize(t), token };
}

export async function revokeToken(ctx: Ctx, id: string) {
  ensureUuid(id, "Chave");
  const t = await db.apiToken.findFirst({ where: { id, organizationId: ctx.organizationId } });
  if (!t || (t.userId !== ctx.userId && !isAdmin(ctx))) throw notFound("Chave");
  if (t.revokedAt) return serialize(t);
  return db.$transaction(async (tx) => {
    const r = await tx.apiToken.update({ where: { id }, data: { revokedAt: new Date() } });
    await audit(tx, ctx, "api_token", id, "REVOKE", { prefix: t.prefix });
    return serialize(r);
  });
}

/** Resolve o usuário de uma chave válida (não revogada, não vencida). Atualiza "último uso" no máximo uma vez por minuto. */
export async function userIdFromToken(token: string): Promise<string | null> {
  if (!/^siigp_[0-9a-f]{8}\.[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const t = await db.apiToken.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!t || t.revokedAt || (t.expiresAt && t.expiresAt <= new Date())) return null;
  if (!t.lastUsedAt || Date.now() - t.lastUsedAt.getTime() > 60_000)
    await db.apiToken.update({ where: { id: t.id }, data: { lastUsedAt: new Date() } }).catch(() => {});
  return t.userId;
}
