import Decimal from "decimal.js";
import type { Expr } from "./ast";
import { displayValue, evaluate, type Cell, type Row } from "./eval";
import { parseFormula, referencedFields } from "./parser";

export const PUBLISHED_EXPRESSIONS = {
  "EQ-FIN-DUP-001":
    "if invoice_number is blank then blank else count_where(department, invoice_number)",
  "EQ-FIN-GP-001":
    "if invoice_number is blank then blank else if amount is blank or material_packaging_cost is blank or actual_delivery_expense is blank or other_direct_expenses is blank then blank else amount - material_packaging_cost - actual_delivery_expense - other_direct_expenses",
  "EQ-FIN-STATUS-001":
    'if invoice_number is blank then blank else if duplicate_count > 1 then "DUPLICATE INVOICE" else if lead_id is blank then "MISSING LEAD ID" else if calculated_gp is blank then "INCOMPLETE DIRECT COSTS" else if calculated_gp < 0 then "NEGATIVE GP — REVIEW" else "READY"',
} as const;

const NUMERIC_FIELDS = new Set([
  "subtotal",
  "total_discount",
  "delivery_customer_charge",
  "amount",
  "material_packaging_cost",
  "ososs_provisional_net_profit",
  "actual_delivery_expense",
  "other_direct_expenses",
  "duplicate_count",
  "calculated_gp",
]);

const NUMERIC_TYPES = new Set(["integer", "decimal", "currency", "percentage"]);

export const PUBLISHED_FORMULA_KEYS = new Set(["EQ-FIN-DUP-001", "EQ-FIN-GP-001", "EQ-FIN-STATUS-001"]);

export type FormulaDef = {
  key: string;
  outputFieldKey: string;
  expression: string;
  versionId: string;
};

export function toCell(field: string, raw: string | null | undefined, dataType?: string): Cell {
  if (raw === null || raw === undefined || raw === "") return null;
  if (dataType && NUMERIC_TYPES.has(dataType)) return new Decimal(raw);
  if (dataType) return raw;
  if (NUMERIC_FIELDS.has(field)) return new Decimal(raw);
  return raw;
}

export function rowFromRecord(record: Record<string, string | null>, fieldTypes?: Record<string, string>): Row {
  const row: Row = {};
  for (const [key, value] of Object.entries(record)) {
    row[key] = toCell(key, value, fieldTypes?.[key]);
  }
  return row;
}

export function detectCycle(formulas: { outputFieldKey: string; expression: string }[]): string | null {
  const parsed = formulas.map((formula) => ({
    output: formula.outputFieldKey,
    refs: referencedFields(parseFormula(formula.expression)),
  }));
  const outputs = new Set(parsed.map((item) => item.output));
  const visiting = new Set<string>();
  const visited = new Set<string>();

  function visit(output: string): string | null {
    if (visiting.has(output)) return output;
    if (visited.has(output)) return null;
    visiting.add(output);
    const node = parsed.find((item) => item.output === output);
    if (node) {
      for (const ref of node.refs) {
        if (outputs.has(ref)) {
          const found = visit(ref);
          if (found) return found;
        }
      }
    }
    visiting.delete(output);
    visited.add(output);
    return null;
  }

  for (const output of outputs) {
    const found = visit(output);
    if (found) return found;
  }
  return null;
}

export function orderFormulas(formulas: FormulaDef[]): FormulaDef[] {
  const cycle = detectCycle(formulas);
  if (cycle) {
    throw new Error(`Formula cycle at ${cycle}.`);
  }
  const pending = [...formulas];
  const ordered: FormulaDef[] = [];
  const ready = new Set<string>();
  while (pending.length) {
    const index = pending.findIndex((formula) =>
      referencedFields(parseFormula(formula.expression))
        .filter((field) => pending.some((item) => item.outputFieldKey === field) || ordered.some((item) => item.outputFieldKey === field))
        .every((field) => ready.has(field)),
    );
    if (index === -1) throw new Error("Formula dependencies could not be ordered.");
    const [next] = pending.splice(index, 1);
    ordered.push(next);
    ready.add(next.outputFieldKey);
  }
  return ordered;
}

export type Calculated = {
  fieldKey: string;
  versionId: string;
  numeric: string | null;
  text: string | null;
  status: "ok" | "error" | "skipped";
  error?: string;
};

export function aggregationGroupKeys(expression: string): string[][] {
  const groups: string[][] = [];
  function walk(node: Expr) {
    if (node.type === "call" && node.name === "count_where") groups.push(node.args);
    if (node.type === "call" && node.name === "sum_where") groups.push(node.args.slice(1));
    if (node.type === "if") {
      walk(node.cond);
      walk(node.then);
      walk(node.else);
    }
    if (node.type === "binary") {
      walk(node.left);
      walk(node.right);
    }
    if (node.type === "is_blank") walk(node.value);
    if (node.type === "fn") node.args.forEach(walk);
  }
  walk(parseFormula(expression));
  return groups;
}

export function calculateRows(
  formulas: FormulaDef[],
  records: Record<string, string | null>[],
  fieldTypes?: Record<string, string>,
  options?: { freeze?: boolean[]; only?: Set<number> },
): Calculated[][] {
  const ordered = orderFormulas(formulas);
  const compiled = ordered.map((formula) => ({ ...formula, ast: parseFormula(formula.expression) as Expr }));
  const rows = records.map((record) => rowFromRecord(record, fieldTypes));
  const results: Calculated[][] = records.map(() => []);

  for (const formula of compiled) {
    rows.forEach((row, index) => {
      if (options?.only && !options.only.has(index)) return;
      if (options?.freeze?.[index]) {
        results[index].push({
          fieldKey: formula.outputFieldKey,
          versionId: formula.versionId,
          numeric: null,
          text: null,
          status: "skipped",
        });
        return;
      }
      try {
        const value = evaluate(formula.ast, row, rows);
        if (typeof value === "boolean") {
          throw new Error(`${formula.key} returned a condition instead of a value.`);
        }
        row[formula.outputFieldKey] = value;
        records[index][formula.outputFieldKey] = value instanceof Decimal ? value.toFixed(4) : value;
        results[index].push({
          fieldKey: formula.outputFieldKey,
          versionId: formula.versionId,
          numeric: value instanceof Decimal ? value.toFixed(4) : null,
          text: typeof value === "string" ? value : null,
          status: "ok",
        });
      } catch (error) {
        if (PUBLISHED_FORMULA_KEYS.has(formula.key)) throw error;
        results[index].push({
          fieldKey: formula.outputFieldKey,
          versionId: formula.versionId,
          numeric: null,
          text: null,
          status: "error",
          error: error instanceof Error ? error.message : "The calculation failed.",
        });
      }
    });
  }
  return results;
}

export function canonical(value: Cell | boolean): string {
  if (value instanceof Decimal) {
    return value.toFixed();
  }
  return displayValue(value);
}
