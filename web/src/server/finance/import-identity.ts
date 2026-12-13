/**
 * Stable identity for imported invoice rows.
 *
 * The sheet row number is provenance, not identity: reordering the workbook or inserting a row above must never update
 * the wrong invoice. Each imported row gets a fingerprint of its Ossos source columns. Matching rules per incoming row:
 *
 *  1. same department + invoice number + identical fingerprint already stored  → `unchanged` (nothing financial changes)
 *  2. invoice number appears once in the workbook and has exactly one stored copy → `revised` (update that copy)
 *  3. anything else (number repeated in the workbook, or several stored copies)   → `new_copy` (insert; the duplicate
 *     group is created or extended and Finance resolves it)
 *
 * Rule 3 deliberately prefers an extra row over a wrong update: a new row is visible in Duplicate Resolution, a wrong
 * update is silent.
 */
import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "../db/schema";
import { salesInvoices } from "../db/schema";
import type { Invoice } from "./duplicates";

export const FINGERPRINT_FIELDS = [
  "invoiceNumber",
  "leadId",
  "orderDate",
  "subtotal",
  "totalDiscount",
  "deliveryCustomerCharge",
  "amount",
  "materialPackagingCost",
  "osossProvisionalNetProfit",
  "osossCustomerId",
] as const;

export type SourceColumns = Partial<Record<(typeof FINGERPRINT_FIELDS)[number], string | number | null | undefined>>;

const MONEY: ReadonlySet<string> = new Set(["subtotal", "totalDiscount", "deliveryCustomerCharge", "amount", "materialPackagingCost", "osossProvisionalNetProfit"]);

export function normalizeSourceValue(key: string, value: string | number | null | undefined) {
  if (value === null || value === undefined) return "";
  const text = String(value).trim();
  if (text === "") return "";
  if (MONEY.has(key)) {
    const n = Number(text);
    return Number.isFinite(n) ? n.toFixed(4) : text;
  }
  if (key === "orderDate") return text.slice(0, 10);
  return text;
}

export function sourceFingerprint(row: SourceColumns) {
  const canonical = FINGERPRINT_FIELDS.map((key) => `${key}=${normalizeSourceValue(key, row[key])}`).join("\u001f");
  return createHash("sha256").update(canonical).digest("hex");
}

export function invoiceFingerprint(invoice: Invoice) {
  return sourceFingerprint({
    invoiceNumber: invoice.invoiceNumber,
    leadId: invoice.leadId,
    orderDate: invoice.orderDate,
    subtotal: invoice.subtotal,
    totalDiscount: invoice.totalDiscount,
    deliveryCustomerCharge: invoice.deliveryCustomerCharge,
    amount: invoice.amount,
    materialPackagingCost: invoice.materialPackagingCost,
    osossProvisionalNetProfit: invoice.osossProvisionalNetProfit,
    osossCustomerId: invoice.osossCustomerId,
  });
}

export type MatchAction = "unchanged" | "revised" | "new_copy";
export type Match = { action: MatchAction; existing: Invoice | null; fingerprint: string; reason: string };

type Db = PostgresJsDatabase<typeof schema>;

/**
 * Loads stored copies for one (department, invoice number), optionally scoped to an organisation (for scripts that run
 * outside the tenant context). Rows imported before fingerprints existed keep `sourceFingerprint` null here; `decideMatch`
 * computes it from the stored columns, and callers persist it on the first unchanged match.
 */
export async function storedCopies(database: Db, department: string, invoiceNumber: string, organizationId?: string): Promise<Invoice[]> {
  const filters = [eq(salesInvoices.department, department), eq(salesInvoices.invoiceNumber, invoiceNumber)];
  if (organizationId) filters.push(eq(salesInvoices.organizationId, organizationId));
  return database.select().from(salesInvoices).where(and(...filters));
}

export function decideMatch(incoming: SourceColumns, copies: Invoice[], occurrencesInFile: number): Match {
  const fingerprint = sourceFingerprint(incoming);
  const same = copies.find((row) => (row.sourceFingerprint ?? invoiceFingerprint(row)) === fingerprint);
  if (same) return { action: "unchanged", existing: same, fingerprint, reason: "Identical source columns already stored." };
  if (copies.length === 0) {
    return {
      action: "new_copy",
      existing: null,
      fingerprint,
      reason: occurrencesInFile > 1
        ? `The invoice number appears ${occurrencesInFile} times in the workbook and every stored copy already matched another row; stored as a new copy.`
        : "No stored copy.",
    };
  }
  if (copies.length === 1 && occurrencesInFile === 1) {
    return { action: "revised", existing: copies[0], fingerprint, reason: "One stored copy, one workbook row, different source columns: treated as a revision." };
  }
  return {
    action: "new_copy",
    existing: null,
    fingerprint,
    reason: copies.length > 1
      ? `${copies.length} stored copies already exist; a non-matching row is stored as a new copy for Finance to resolve.`
      : `The invoice number appears ${occurrencesInFile} times in the workbook; a non-matching row is stored as a new copy for Finance to resolve.`,
  };
}
