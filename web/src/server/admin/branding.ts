import { eq } from "drizzle-orm";
import { hasGrant, type Session } from "../access";
import { auditEvents, brandSettings } from "../db/schema";
import { blobPath, writeBlob } from "../files";
import { currentDb, withTenant } from "../tenant";

const HEX = /^#[0-9a-f]{6}$/;
const LOGO_MAX_BYTES = 512 * 1024;

/** PNG, JPEG or WebP by magic bytes. SVG is refused because it can carry script. */
export function logoType(bytes: Buffer) {
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.subarray(0, 4).toString("latin1") === "RIFF" && bytes.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  return null;
}

export async function getBranding(session: Session) {
  if (!session.organizationId) return null;
  return withTenant(session, async () => {
    const [row] = await currentDb().select().from(brandSettings).where(eq(brandSettings.organizationId, session.organizationId!)).limit(1);
    return row ?? null;
  });
}

export async function saveBranding(session: Session, input: { productName: string; primaryColor: string; accentColor: string; logo?: File | null; removeLogo?: boolean }) {
  if (!session.organizationId || !hasGrant(session, "organization.settings", "write")) return { ok: false as const, error: "Forbidden" };
  const productName = input.productName.trim().slice(0, 60);
  const primaryColor = input.primaryColor.trim().toLowerCase() || null;
  const accentColor = input.accentColor.trim().toLowerCase() || null;
  if (!productName) return { ok: false as const, error: "Enter a display name." };
  if ((primaryColor && !HEX.test(primaryColor)) || (accentColor && !HEX.test(accentColor))) return { ok: false as const, error: "Colours must be hex values like #142c26." };
  let logo: { logoFile: string | null; logoContentType: string | null } | undefined = input.removeLogo ? { logoFile: null, logoContentType: null } : undefined;
  if (input.logo && input.logo.size > 0) {
    if (input.logo.size > LOGO_MAX_BYTES) return { ok: false as const, error: "The logo must be 512 KB or smaller." };
    const bytes = Buffer.from(await input.logo.arrayBuffer());
    const type = logoType(bytes);
    if (!type) return { ok: false as const, error: "The logo must be a PNG, JPEG or WebP image." };
    logo = { logoFile: await writeBlob(bytes), logoContentType: type };
  }
  return withTenant(session, async () => {
    const values = { productName, primaryColor, accentColor, ...logo };
    await currentDb().insert(brandSettings).values({ organizationId: session.organizationId!, ...values })
      .onConflictDoUpdate({ target: brandSettings.organizationId, set: values });
    await currentDb().insert(auditEvents).values({ actorId: session.userId, action: "brand.updated", entity: "organization", entityId: session.organizationId!, after: { productName, primaryColor, accentColor, logo: logo?.logoFile ?? "unchanged" } });
    return { ok: true as const };
  });
}

/** The current organization's logo, for the authenticated logo route. */
export async function logoForSession(session: Session) {
  const brand = await getBranding(session);
  if (!brand?.logoFile || !brand.logoContentType) return null;
  return { path: blobPath(brand.logoFile), contentType: brand.logoContentType };
}
