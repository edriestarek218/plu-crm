import { and, eq } from "drizzle-orm";
import type { Session } from "../access";
import { externalOrderRefs } from "../db/schema";
import type { SourceCell } from "../exchange/parse";
import { currentDb } from "../tenant";
import { recordExternalOrder } from "./operations";

type Mapping = { sourceHeader: string; fieldKey: string; required: boolean };
type Profile = { datasetKey: string; headerRow: number; identityFields: string[]; defaults: Record<string, string> };
export type PreparedOrder = { sourceRow: number; values: Record<string, string | null>; action: string; reason: string; matchId: string | null; matchCount: number };

export async function prepareOrderRows(profile: Profile, mappings: Mapping[], table: SourceCell[][]): Promise<PreparedOrder[]> {
  if (table.length === 0) return [];
  const headers = table[0].map((cell) => cell.text ?? "");
  const prepared: PreparedOrder[] = [];
  const seen = new Map<string, number>();
  for (let index = 1; index < table.length; index += 1) {
    const source = table[index];
    if (source.every((cell) => cell.text === null)) continue;
    const values: Record<string, string | null> = { ...profile.defaults };
    const problems: string[] = [];
    for (const mapping of mappings) {
      const column = headers.indexOf(mapping.sourceHeader);
      const text = column >= 0 ? source[column]?.text ?? null : null;
      if (mapping.fieldKey === "authorized_value" && text && !/^-?\d+(\.\d+)?$/.test(text.trim())) problems.push(`${mapping.sourceHeader}: Enter a number, or leave the cell blank.`);
      else if (text !== null) values[mapping.fieldKey] = text;
      if (mapping.required && !values[mapping.fieldKey]) problems.push(`${mapping.sourceHeader} is required.`);
    }
    for (const key of profile.identityFields) if (!values[key]) problems.push(`${key} is required to identify the record.`);
    const identity = profile.identityFields.map((key) => values[key] ?? "").join("\u0000");
    seen.set(identity, (seen.get(identity) ?? 0) + 1);
    const matches = problems.length ? [] : await currentDb().select({ id: externalOrderRefs.id }).from(externalOrderRefs).where(and(
      eq(externalOrderRefs.sourceSystem, values.source_system ?? ""),
      eq(externalOrderRefs.externalOrderId, values.external_order_id ?? ""),
    ));
    let action = matches.length > 1 ? "ambiguous" : matches.length === 1 ? "update" : "create";
    if ((seen.get(identity) ?? 0) > 1) action = "duplicate";
    if (problems.length) action = "reject";
    prepared.push({
      sourceRow: index + profile.headerRow,
      values,
      action,
      reason: problems[0] ?? (action === "duplicate" ? "This identity appears more than once in the file." : ""),
      matchId: matches.length === 1 ? matches[0].id : null,
      matchCount: matches.length,
    });
  }
  return prepared;
}

export async function writeOrderRow(session: Session, values: Record<string, string | null>) {
  const authoritative = /^(1|true|yes)$/i.test(values.authoritative ?? "");
  const saved = await recordExternalOrder(session, {
    sourceSystem: values.source_system ?? "",
    externalOrderId: values.external_order_id ?? "",
    department: values.department ?? "",
    leadId: values.lead_id ?? undefined,
    customerId: values.customer_id ?? undefined,
    orderDate: values.order_date ?? undefined,
    authorizedValue: values.authorized_value ?? undefined,
    orderStatus: values.order_status ?? undefined,
    executionStatus: values.execution_status ?? undefined,
    invoiceReference: values.invoice_reference ?? undefined,
    sourceVersion: values.source_version ?? undefined,
    authoritative,
    idempotencyKey: `import:${values.source_system}:${values.external_order_id}:${values.source_version ?? ""}`,
  }, { skipRate: true });
  if (!saved.ok) throw new Error(saved.error);
  return saved.id;
}
