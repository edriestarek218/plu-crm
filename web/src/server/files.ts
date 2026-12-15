import { createHash, randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { and, desc, eq, inArray, isNull, notInArray } from "drizzle-orm";
import { hasGrant, TECHNICAL_ROLE, type Session } from "./access";
import { isUuid } from "./analytics/crm-activity";
import { customerVisibility } from "./crm/customers";
import { leadVisible } from "./crm/leads";
import { customers, fileFolderGrants, fileFolders, leads, roles, storedFiles, users } from "./db/schema";
import { currentDb, withTenant } from "./tenant";

/** The only accepted types. The stored type comes from the extension, never from the browser. */
const TYPES: Record<string, string> = {
  pdf: "application/pdf",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  csv: "text/csv",
  txt: "text/plain",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};
export const ACCEPTED_EXTENSIONS = Object.keys(TYPES).map((ext) => `.${ext}`).join(",");

export function storageDir() {
  return process.env.PLU_FILE_STORAGE_DIR || path.join(process.cwd(), "storage", "files");
}

export function maxFileBytes() {
  const mb = Number(process.env.PLU_FILE_MAX_MB || 20);
  return (Number.isFinite(mb) && mb > 0 ? mb : 20) * 1024 * 1024;
}

/** The user's file name, reduced to a display name: no directories, no control characters. */
export function cleanFileName(name: string) {
  return (name.split(/[\\/]/).pop() ?? "").replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 200);
}

export function contentTypeFor(name: string) {
  const ext = name.includes(".") ? name.split(".").pop()!.toLowerCase() : "";
  return TYPES[ext] ?? null;
}

export function attachmentDisposition(name: string) {
  const ascii = name.replace(/[^\x20-\x7e]|["\\]/g, "_");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

/** Path of a stored blob. Keys are uuids generated here, so a user-supplied name never reaches the file system. */
export function blobPath(key: string) {
  if (!isUuid(key)) throw new Error("Invalid storage key.");
  return path.join(storageDir(), key);
}

export async function writeBlob(bytes: Buffer) {
  const key = randomUUID();
  await mkdir(storageDir(), { recursive: true });
  await writeFile(blobPath(key), bytes, { flag: "wx" });
  return key;
}

type Access = "read" | "write";

/** Folder ids the caller can read or write. `files:admin` sees every folder with write access. */
async function accessibleFolders(session: Session): Promise<Map<string, Access>> {
  if (hasGrant(session, "files", "admin")) {
    return new Map((await currentDb().select({ id: fileFolders.id }).from(fileFolders)).map((row) => [row.id, "write"]));
  }
  if (!hasGrant(session, "files", "read") || session.roles.length === 0) return new Map();
  const rows = await currentDb().select({ folderId: fileFolderGrants.folderId, access: fileFolderGrants.access }).from(fileFolderGrants)
    .innerJoin(roles, eq(roles.id, fileFolderGrants.roleId)).where(inArray(roles.code, session.roles));
  const result = new Map<string, Access>();
  for (const row of rows) if (result.get(row.folderId) !== "write") result.set(row.folderId, row.access as Access);
  return result;
}

export async function listFolders(session: Session) {
  if (!session.organizationId || !hasGrant(session, "files", "read")) return null;
  return withTenant(session, async () => {
    const access = await accessibleFolders(session);
    if (!access.size) return [];
    const rows = await currentDb().select().from(fileFolders).where(inArray(fileFolders.id, [...access.keys()])).orderBy(fileFolders.name);
    return rows.map((row) => ({ ...row, access: access.get(row.id)! }));
  });
}

export async function createFolder(session: Session, name: string) {
  if (!session.organizationId || !hasGrant(session, "files", "admin")) return { ok: false as const, error: "Forbidden" };
  const clean = name.trim().slice(0, 80);
  if (!clean) return { ok: false as const, error: "Enter a folder name." };
  return withTenant(session, async () => {
    const [created] = await currentDb().insert(fileFolders).values({ name: clean, createdBy: session.userId }).onConflictDoNothing().returning({ id: fileFolders.id });
    return created ? { ok: true as const, id: created.id } : { ok: false as const, error: "A folder with that name already exists." };
  });
}

/** Sets one role's access to a folder: none, read or write. */
export async function setFolderGrant(session: Session, folderId: string, roleId: string, access: string) {
  if (!session.organizationId || !hasGrant(session, "files", "admin")) return { ok: false as const, error: "Forbidden" };
  if (!isUuid(folderId) || !isUuid(roleId) || !["none", "read", "write"].includes(access)) return { ok: false as const, error: "Choose a folder, a role and an access level." };
  return withTenant(session, async () => {
    const [folder] = await currentDb().select({ id: fileFolders.id }).from(fileFolders).where(eq(fileFolders.id, folderId)).limit(1);
    const [role] = await currentDb().select({ id: roles.id }).from(roles).where(and(eq(roles.id, roleId), notInArray(roles.code, [TECHNICAL_ROLE, "platform_administrator"]))).limit(1);
    if (!folder || !role) return { ok: false as const, error: "Choose a folder, a role and an access level." };
    await currentDb().delete(fileFolderGrants).where(and(eq(fileFolderGrants.folderId, folderId), eq(fileFolderGrants.roleId, roleId)));
    if (access !== "none") await currentDb().insert(fileFolderGrants).values({ folderId, roleId, access });
    return { ok: true as const };
  });
}

/** A folder with its files; for files:admin also the role grants and the roles that can be granted. */
export async function folderDetail(session: Session, folderId: string) {
  if (!session.organizationId || !hasGrant(session, "files", "read") || !isUuid(folderId)) return null;
  return withTenant(session, async () => {
    const access = (await accessibleFolders(session)).get(folderId);
    if (!access) return null;
    const [folder] = await currentDb().select().from(fileFolders).where(eq(fileFolders.id, folderId)).limit(1);
    const files = await currentDb().select({ file: storedFiles, uploadedBy: users.name }).from(storedFiles)
      .innerJoin(users, eq(users.id, storedFiles.uploadedBy))
      .where(and(eq(storedFiles.folderId, folderId), isNull(storedFiles.deletedAt))).orderBy(desc(storedFiles.createdAt)).limit(500);
    const admin = hasGrant(session, "files", "admin");
    const grants = admin ? await currentDb().select({ roleId: fileFolderGrants.roleId, access: fileFolderGrants.access }).from(fileFolderGrants).where(eq(fileFolderGrants.folderId, folderId)) : [];
    const roleRows = admin ? await currentDb().select({ id: roles.id, code: roles.code, label: roles.label }).from(roles).where(notInArray(roles.code, [TECHNICAL_ROLE, "platform_administrator"])).orderBy(roles.code) : [];
    return { folder, access, files, grants, roles: roleRows };
  });
}

export async function uploadFile(session: Session, input: { folderId: string; file: File; customerId?: string; leadId?: string }) {
  if (!session.organizationId || !hasGrant(session, "files", "read")) return { ok: false as const, error: "Forbidden" };
  const originalName = cleanFileName(input.file.name);
  const contentType = contentTypeFor(originalName);
  if (!originalName || !contentType) return { ok: false as const, error: `This file type is not allowed. Accepted: ${ACCEPTED_EXTENSIONS}.` };
  if (input.file.size === 0) return { ok: false as const, error: "The file is empty." };
  if (input.file.size > maxFileBytes()) return { ok: false as const, error: `The file is larger than ${maxFileBytes() / 1024 / 1024} MB.` };
  if (!isUuid(input.folderId) || (input.customerId && !isUuid(input.customerId)) || (input.leadId && !isUuid(input.leadId))) return { ok: false as const, error: "Choose a folder." };
  return withTenant(session, async () => {
    if ((await accessibleFolders(session)).get(input.folderId) !== "write") return { ok: false as const, error: "You cannot upload to this folder." };
    let customerId = input.customerId || null;
    if (input.leadId) {
      const [lead] = await currentDb().select({ customerId: leads.customerId }).from(leads).where(and(eq(leads.id, input.leadId), await leadVisible(session))).limit(1);
      if (!lead) return { ok: false as const, error: "The lead was not found." };
      if (customerId && customerId !== lead.customerId) return { ok: false as const, error: "The lead belongs to a different customer." };
      customerId = lead.customerId;
    } else if (customerId) {
      const [visible] = await currentDb().select({ id: customers.id }).from(customers).where(and(eq(customers.id, customerId), await customerVisibility(session))).limit(1);
      if (!visible) return { ok: false as const, error: "The customer was not found." };
    }
    const bytes = Buffer.from(await input.file.arrayBuffer());
    const storageKey = await writeBlob(bytes);
    try {
      const [created] = await currentDb().insert(storedFiles).values({
        folderId: input.folderId, originalName, storageKey, contentType, sizeBytes: bytes.length,
        sha256: createHash("sha256").update(bytes).digest("hex"), customerId, leadId: input.leadId || null, uploadedBy: session.userId,
      }).returning({ id: storedFiles.id });
      return { ok: true as const, id: created.id };
    } catch (error) {
      await unlink(blobPath(storageKey)).catch(() => {});
      throw error;
    }
  });
}

export async function fileForDownload(session: Session, id: string) {
  if (!session.organizationId || !hasGrant(session, "files", "read") || !isUuid(id)) return null;
  return withTenant(session, async () => {
    const [file] = await currentDb().select().from(storedFiles).where(and(eq(storedFiles.id, id), isNull(storedFiles.deletedAt))).limit(1);
    if (!file || !(await accessibleFolders(session)).has(file.folderId)) return null;
    return { path: blobPath(file.storageKey), name: file.originalName, contentType: file.contentType, size: file.sizeBytes };
  });
}

// shortcut: delete is soft and keeps the blob on disk; add a purge job if storage or erasure requests need it.
export async function deleteFile(session: Session, id: string) {
  if (!session.organizationId || !hasGrant(session, "files", "read") || !isUuid(id)) return { ok: false as const, error: "Forbidden" };
  return withTenant(session, async () => {
    const [file] = await currentDb().select({ folderId: storedFiles.folderId }).from(storedFiles).where(and(eq(storedFiles.id, id), isNull(storedFiles.deletedAt))).limit(1);
    if (!file || (await accessibleFolders(session)).get(file.folderId) !== "write") return { ok: false as const, error: "Forbidden" };
    await currentDb().update(storedFiles).set({ deletedAt: new Date(), deletedBy: session.userId }).where(eq(storedFiles.id, id));
    return { ok: true as const, folderId: file.folderId };
  });
}

/** Files linked to a customer or lead the caller can see, in folders the caller can read, plus the folders the caller can upload to. */
export async function filesForRecord(session: Session, record: { customerId?: string; leadId?: string }) {
  if (!session.organizationId || !hasGrant(session, "files", "read")) return null;
  if ((record.leadId && !isUuid(record.leadId)) || (record.customerId && !isUuid(record.customerId))) return null;
  return withTenant(session, async () => {
    if (record.leadId) {
      const [lead] = await currentDb().select({ id: leads.id }).from(leads).where(and(eq(leads.id, record.leadId), await leadVisible(session))).limit(1);
      if (!lead) return null;
    } else if (record.customerId) {
      const [customer] = await currentDb().select({ id: customers.id }).from(customers).where(and(eq(customers.id, record.customerId), await customerVisibility(session))).limit(1);
      if (!customer) return null;
    } else return null;
    const access = await accessibleFolders(session);
    if (!access.size) return { files: [], uploadFolders: [] };
    const files = await currentDb().select().from(storedFiles).where(and(
      inArray(storedFiles.folderId, [...access.keys()]), isNull(storedFiles.deletedAt),
      record.leadId ? eq(storedFiles.leadId, record.leadId) : eq(storedFiles.customerId, record.customerId!),
    )).orderBy(desc(storedFiles.createdAt)).limit(200);
    const writable = [...access].filter(([, level]) => level === "write").map(([id]) => id);
    const uploadFolders = writable.length ? await currentDb().select({ id: fileFolders.id, name: fileFolders.name }).from(fileFolders).where(inArray(fileFolders.id, writable)).orderBy(fileFolders.name) : [];
    return { files, uploadFolders };
  });
}
