import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import { hasGrant, technicalResource, type Session } from "../access";
import { isUuid } from "../analytics/crm-activity";
import { getSession } from "../auth";
import { db, sql } from "../db";
import { auditEvents, integrationTokens, users } from "../db/schema";
import { currentDb, withTenant } from "../tenant";

/** Grants an integration token may carry: what /api/integration/v1/* checks. */
export const INTEGRATION_SCOPES = ["crm.customers:read", "sales.orders:read", "sales.orders:write"] as const;

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export async function listTokens(session: Session) {
  if (!session.organizationId || !hasGrant(session, "integration.tokens", "admin")) return null;
  return withTenant(session, async () => currentDb().select({
    id: integrationTokens.id, name: integrationTokens.name, prefix: integrationTokens.tokenPrefix, scopes: integrationTokens.scopes,
    createdAt: integrationTokens.createdAt, lastUsedAt: integrationTokens.lastUsedAt, revokedAt: integrationTokens.revokedAt, createdBy: users.name,
  }).from(integrationTokens).innerJoin(users, eq(users.id, integrationTokens.createdBy)).orderBy(desc(integrationTokens.createdAt)));
}

/** Creates a token and returns it once; only its sha256 is stored. Scopes must be grants the creator holds. */
export async function createToken(session: Session, input: { name: string; scopes: string[] }) {
  if (!session.organizationId || !hasGrant(session, "integration.tokens", "admin")) return { ok: false as const, error: "Forbidden" };
  const name = input.name.trim().slice(0, 80);
  const scopes = [...new Set(input.scopes)].sort();
  if (!name) return { ok: false as const, error: "Name the integration." };
  if (!scopes.length || scopes.some((scope) => !(INTEGRATION_SCOPES as readonly string[]).includes(scope))) return { ok: false as const, error: "Choose at least one scope." };
  if (scopes.some((scope) => !session.grants.includes(scope))) return { ok: false as const, error: "You can grant only permissions your own role already has." };
  const token = `plu_${randomBytes(32).toString("base64url")}`;
  return withTenant(session, async () => {
    const [created] = await currentDb().insert(integrationTokens).values({ name, scopes, tokenHash: hashToken(token), tokenPrefix: token.slice(0, 10), createdBy: session.userId }).returning({ id: integrationTokens.id });
    await currentDb().insert(auditEvents).values({ actorId: session.userId, action: "integration.token.created", entity: "integration_token", entityId: created.id, after: { name, scopes } });
    return { ok: true as const, id: created.id, token };
  });
}

export async function revokeToken(session: Session, id: string) {
  if (!session.organizationId || !hasGrant(session, "integration.tokens", "admin")) return { ok: false as const, error: "Forbidden" };
  if (!isUuid(id)) return { ok: false as const, error: "The token was not found." };
  return withTenant(session, async () => {
    const [revoked] = await currentDb().update(integrationTokens).set({ revokedAt: new Date(), revokedBy: session.userId })
      .where(and(eq(integrationTokens.id, id), isNull(integrationTokens.revokedAt))).returning({ id: integrationTokens.id });
    if (!revoked) return { ok: false as const, error: "The token was not found." };
    await currentDb().insert(auditEvents).values({ actorId: session.userId, action: "integration.token.revoked", entity: "integration_token", entityId: id });
    return { ok: true as const };
  });
}

/** A session for a bearer token: its scopes, cut down to what its creator still holds in that organization. Null if unknown, revoked or the creator is inactive. */
export async function sessionFromToken(token: string): Promise<Session | null> {
  if (!token.startsWith("plu_")) return null;
  const [row] = await sql<{ id: string; organization_id: string; created_by: string; name: string; scopes: string[] }[]>`select * from app_integration_token(${hashToken(token)})`;
  if (!row) return null;
  const [creator] = await db.select({ active: users.active }).from(users).where(eq(users.id, row.created_by)).limit(1);
  if (!creator?.active) return null;
  const access = await sql<{ organization_id: string | null; organization_name: string | null; synthetic: boolean | null; resource: string; action: string }[]>`select * from app_user_access(${row.created_by}::uuid) where organization_id = ${row.organization_id}::uuid`;
  if (!access.length) return null;
  const held = new Set(access.filter((grant) => !technicalResource(grant.resource)).map((grant) => `${grant.resource}:${grant.action}`));
  return {
    userId: row.created_by, email: "", name: `Integration: ${row.name}`, roles: [], organizationId: row.organization_id,
    organizationName: access[0].organization_name, synthetic: Boolean(access[0].synthetic), grants: row.scopes.filter((scope) => held.has(scope)),
  };
}

/** Bearer token if one is sent (and then only the token counts), otherwise the browser session. */
export async function integrationSession(request: Request) {
  const header = request.headers.get("authorization") ?? "";
  if (/^bearer /i.test(header)) return sessionFromToken(header.slice(7).trim());
  return getSession();
}
