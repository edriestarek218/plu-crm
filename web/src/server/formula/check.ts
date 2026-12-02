import type { Expr } from "./ast";
import { parseFormula, referencedFields } from "./parser";
import { FormulaSyntaxError } from "./ast";
import Decimal from "decimal.js";

const NUMERIC = new Set(["integer", "decimal", "currency", "percentage"]);

type Scale = "points" | "fraction" | "plain";

type Checked =
  | { ok: true; kind: "text" | "boolean" | "blank" }
  | { ok: true; kind: "number"; scale: Scale; literal: string | null }
  | { ok: false; error: string };

export function validateExpression(
  expression: string,
  fieldTypes: Record<string, string>,
  outputType: string,
): { ok: true; refs: string[] } | { ok: false; error: string } {
  let ast: Expr;
  try {
    ast = parseFormula(expression);
  } catch (error) {
    return { ok: false, error: error instanceof FormulaSyntaxError || error instanceof Error ? error.message : "The formula could not be read." };
  }
  const refs = referencedFields(ast);
  for (const ref of refs) {
    if (!(ref in fieldTypes)) return { ok: false, error: `Column ${ref} is not on this dataset.` };
  }
  const kind = kindOf(ast, fieldTypes);
  if (!kind.ok) return kind;
  if (kind.kind === "number") {
    if (!NUMERIC.has(outputType)) return { ok: false, error: `This expression does not fit a ${outputType} column.` };
    const fit = numericOutput(outputType, kind);
    if (!fit.ok) return fit;
  } else if (!outputAccepts(outputType, kind.kind)) {
    return { ok: false, error: `This expression does not fit a ${outputType} column.` };
  }
  return { ok: true, refs };
}

function numericOutput(outputType: string, value: { scale: Scale; literal: string | null }): { ok: true } | { ok: false; error: string } {
  if (outputType === "percentage") {
    if (value.scale === "points" || (value.scale === "plain" && value.literal !== null)) return { ok: true };
    if (value.scale === "fraction") {
      return { ok: false, error: "This result is a fraction of 1. Multiply it by 100 before storing a percentage, or remove percent() when the value is already in points." };
    }
    return { ok: false, error: "This result is an ordinary number, not percentage points. A percentage column stores 12.5 for 12.5%." };
  }
  if (value.scale === "points") {
    return { ok: false, error: "This result is percentage points. Use percent(field) before a currency or decimal calculation, so 12.5% becomes 0.125." };
  }
  if (value.scale === "fraction") {
    return { ok: false, error: "percent() produces a fraction. Multiply it by an amount before storing a currency or decimal." };
  }
  return { ok: true };
}

function outputAccepts(dataType: string, kind: "text" | "boolean" | "blank") {
  if (kind === "blank") return true;
  if (NUMERIC.has(dataType)) return false;
  if (dataType === "text" || dataType === "long_text") return kind === "text";
  if (dataType === "boolean") return kind === "boolean";
  return false;
}

function number(scale: Scale, literal: string | null = null): Checked {
  return { ok: true, kind: "number", scale, literal };
}

function kindOf(expr: Expr, fieldTypes: Record<string, string>): Checked {
  switch (expr.type) {
    case "blank":
      return { ok: true, kind: "blank" };
    case "number":
      return number("plain", expr.value);
    case "call":
      if (expr.name === "sum_where" && !NUMERIC.has(fieldTypes[expr.args[0]] ?? "")) {
        return { ok: false, error: `${expr.args[0]} must be a number to add up.` };
      }
      return number(expr.name === "sum_where" && fieldTypes[expr.args[0]] === "percentage" ? "points" : "plain");
    case "string":
      return { ok: true, kind: "text" };
    case "is_blank":
      return { ok: true, kind: "boolean" };
    case "field":
      return fieldKind(expr.name, fieldTypes);
    case "fn":
      return fnKind(expr, fieldTypes);
    case "if":
      return ifKind(expr, fieldTypes);
    case "binary":
      return binaryKind(expr, fieldTypes);
    default:
      return { ok: false, error: "Unsupported formula." };
  }
}

function fieldKind(name: string, fieldTypes: Record<string, string>): Checked {
  const dataType = fieldTypes[name];
  if (!dataType) return { ok: false, error: `Column ${name} is not on this dataset.` };
  if (dataType === "percentage") return number("points");
  if (NUMERIC.has(dataType)) return number("plain");
  if (dataType === "boolean") return { ok: true, kind: "boolean" };
  if (dataType === "text" || dataType === "long_text" || dataType === "single_select" || dataType === "reference") {
    return { ok: true, kind: "text" };
  }
  return { ok: false, error: `Column ${name} cannot be used in a formula yet.` };
}

function fnKind(expr: Extract<Expr, { type: "fn" }>, fieldTypes: Record<string, string>): Checked {
  if (expr.name === "percent") {
    const arg = kindOf(expr.args[0], fieldTypes);
    if (!arg.ok) return arg;
    if (arg.kind !== "number" && arg.kind !== "blank") return { ok: false, error: "percent() needs a number." };
    if (arg.kind === "number" && arg.scale === "fraction") {
      return { ok: false, error: "percent() is already applied. Do not divide by 100 twice." };
    }
    return number("fraction");
  }
  if (expr.name === "round") {
    const value = kindOf(expr.args[0], fieldTypes);
    if (!value.ok) return value;
    const places = kindOf(expr.args[1], fieldTypes);
    if (!places.ok) return places;
    if (places.kind !== "number" || places.literal === null) return { ok: false, error: "Round places must be a number." };
    if (value.kind === "blank") return number("plain");
    if (value.kind !== "number") return { ok: false, error: "round needs a number." };
    return number(value.scale);
  }
  const parts: { scale: Scale; literal: string | null }[] = [];
  for (const arg of expr.args) {
    const kind = kindOf(arg, fieldTypes);
    if (!kind.ok) return kind;
    if (kind.kind === "blank") continue;
    if (kind.kind !== "number") return { ok: false, error: `${expr.name} needs a number.` };
    parts.push(kind);
  }
  return foldScales(parts);
}

function ifKind(expr: Extract<Expr, { type: "if" }>, fieldTypes: Record<string, string>): Checked {
  const cond = kindOf(expr.cond, fieldTypes);
  if (!cond.ok) return cond;
  if (cond.kind !== "boolean" && cond.kind !== "blank") {
    return { ok: false, error: "The condition must be a comparison." };
  }
  const thenKind = kindOf(expr.then, fieldTypes);
  if (!thenKind.ok) return thenKind;
  const elseKind = kindOf(expr.else, fieldTypes);
  if (!elseKind.ok) return elseKind;
  if (thenKind.kind === "blank") return elseKind;
  if (elseKind.kind === "blank") return thenKind;
  if (thenKind.kind !== elseKind.kind) {
    return { ok: false, error: "The two results of a condition must be the same kind of value." };
  }
  if (thenKind.kind !== "number" || elseKind.kind !== "number") return thenKind;
  return foldScales([thenKind, elseKind]);
}

function binaryKind(expr: Extract<Expr, { type: "binary" }>, fieldTypes: Record<string, string>): Checked {
  const left = kindOf(expr.left, fieldTypes);
  if (!left.ok) return left;
  const right = kindOf(expr.right, fieldTypes);
  if (!right.ok) return right;
  if (expr.op === "and" || expr.op === "or") {
    if (![left.kind, right.kind].every((kind) => kind === "boolean" || kind === "blank")) {
      return { ok: false, error: "and and or need comparisons." };
    }
    return { ok: true, kind: "boolean" };
  }
  if (expr.op === "=" || expr.op === "<>") {
    if (left.kind !== "blank" && right.kind !== "blank" && left.kind !== right.kind) {
      return { ok: false, error: "Those two values cannot be compared." };
    }
    return { ok: true, kind: "boolean" };
  }
  if ([left.kind, right.kind].some((kind) => kind === "text" || kind === "boolean")) {
    return { ok: false, error: "This calculation needs numbers. A text or yes/no column cannot be used here." };
  }
  if (expr.op === ">" || expr.op === "<" || expr.op === ">=" || expr.op === "<=") {
    return { ok: true, kind: "boolean" };
  }
  if (left.kind === "blank" || right.kind === "blank") {
    const known = left.kind === "number" ? left : right.kind === "number" ? right : null;
    return number(known?.scale ?? "plain");
  }
  if (left.kind !== "number" || right.kind !== "number") return { ok: false, error: "This calculation needs numbers." };
  return arithmetic(expr.op, left, right);
}

function arithmetic(op: "+" | "-" | "*" | "/", left: { scale: Scale; literal: string | null }, right: { scale: Scale; literal: string | null }): Checked {
  if (op === "+" || op === "-") {
    if (left.scale === "fraction" || right.scale === "fraction") {
      return { ok: false, error: "A percent() fraction cannot be added. Multiply it by an amount, or multiply it by 100 to return to percentage points." };
    }
    return foldScales([left, right]);
  }
  if (op === "*") {
    if (left.scale === "fraction" && right.scale === "fraction") return { ok: false, error: "percent() was applied on both sides." };
    if ((left.scale === "fraction" && isHundred(right)) || (right.scale === "fraction" && isHundred(left))) return number("points");
    if (left.scale === "fraction" && right.scale === "plain") return number("plain");
    if (right.scale === "fraction" && left.scale === "plain") return number("plain");
    if (left.scale === "fraction" || right.scale === "fraction") {
      return { ok: false, error: "Multiply percent() by an amount, or by 100 to store percentage points." };
    }
    if (left.scale === "points" && right.scale === "points") {
      return { ok: false, error: "Multiplying two percentages is not a supported conversion. Use percent() on a rate before multiplying by an amount." };
    }
    if (left.scale === "points" && right.scale === "plain") {
      return right.literal !== null ? number("points") : pointsTimesAmount();
    }
    if (right.scale === "points" && left.scale === "plain") {
      return left.literal !== null ? number("points") : pointsTimesAmount();
    }
    return number("plain");
  }
  if (left.scale === "points" && right.literal !== null && right.scale === "plain") return number("points");
  if (left.scale === "plain" && right.scale === "fraction") return number("plain");
  if (left.scale === "plain" && right.scale === "plain") return number("plain");
  if (left.scale === "points" && right.scale === "points") return number("plain");
  return { ok: false, error: "Use percent() before dividing a percentage by an amount. 12.5% stays 12.5 points until percent() converts it." };
}

function pointsTimesAmount(): Checked {
  return { ok: false, error: "Use percent(rate) before multiplying by an amount. 12.5% is 12.5 points, not 0.125, until percent() converts it." };
}

function foldScales(parts: { scale: Scale; literal: string | null }[]): Checked {
  const meaningful = parts.filter((part, index) => {
    if (part.scale !== "plain" || part.literal === null) return true;
    return !parts.some((other, otherIndex) => otherIndex !== index && other.scale !== "plain");
  });
  const scales = new Set(meaningful.map((part) => part.scale));
  if (scales.size > 1) {
    return { ok: false, error: "Percentage points and an ordinary number cannot be combined. Use percent() when 12.5% should become 0.125." };
  }
  const scale = meaningful[0]?.scale ?? "plain";
  return number(scale);
}

function isHundred(value: { scale: Scale; literal: string | null }) {
  if (value.literal === null) return false;
  try {
    return new Decimal(value.literal).eq(100);
  } catch {
    return false;
  }
}
