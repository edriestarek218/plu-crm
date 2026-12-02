import Decimal from "decimal.js";
import type { Expr } from "./ast";
import { FormulaSyntaxError } from "./ast";

export type Cell = Decimal | string | null;
export type Row = Record<string, Cell>;

export class FormulaEvaluationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FormulaEvaluationError";
  }
}

function asDecimal(value: Cell, label: string): Decimal {
  if (value instanceof Decimal) return value;
  if (typeof value === "string") {
    throw new FormulaEvaluationError(`${label} is text and cannot be used in arithmetic.`);
  }
  throw new FormulaEvaluationError(`${label} is blank.`);
}

function same(left: Cell, right: Cell): boolean {
  if (left === null || right === null) return false;
  if (left instanceof Decimal && right instanceof Decimal) return left.eq(right);
  if (typeof left === "string" && typeof right === "string") return left === right;
  return false;
}

function bothPresent(left: Cell, right: Cell) {
  if (left === null || right === null) {
    throw new FormulaEvaluationError("A blank value cannot be compared as greater or less. Check “is blank” first.");
  }
}

export function evaluate(expr: Expr, row: Row, peers: Row[]): Cell | boolean {
  switch (expr.type) {
    case "blank":
      return null;
    case "number":
      return new Decimal(expr.value);
    case "string":
      return expr.value;
    case "field": {
      if (!(expr.name in row)) {
        throw new FormulaEvaluationError(`Field ${expr.name} is not available.`);
      }
      return row[expr.name];
    }
    case "is_blank":
      return evaluate(expr.value, row, peers) === null;
    case "if": {
      const cond = evaluate(expr.cond, row, peers);
      if (typeof cond !== "boolean") {
        throw new FormulaEvaluationError("IF condition must be a comparison.");
      }
      return evaluate(cond ? expr.then : expr.else, row, peers);
    }
    case "call":
      return evaluateCall(expr, row, peers);
    case "fn":
      return evaluateFn(expr, row, peers);
    case "binary":
      return evaluateBinary(expr, row, peers);
    default:
      throw new FormulaEvaluationError("Unsupported formula.");
  }
}

function evaluateCall(expr: Extract<Expr, { type: "call" }>, row: Row, peers: Row[]): Decimal | null {
  if (expr.name === "count_where") {
    const keys = expr.args;
    return new Decimal(
      peers.filter((peer) => keys.every((key) => same(peer[key] ?? null, row[key] ?? null) && row[key] !== null)).length,
    );
  }
  const [valueKey, ...groups] = expr.args;
  let sum: Decimal | null = null;
  for (const peer of peers) {
    const matches = groups.every((key) => same(peer[key] ?? null, row[key] ?? null) && row[key] !== null);
    if (!matches) continue;
    const value = peer[valueKey] ?? null;
    if (value === null) continue;
    if (typeof value === "string") {
      throw new FormulaEvaluationError(`${valueKey} is text and cannot be added up.`);
    }
    sum = sum === null ? value : sum.plus(value);
  }
  return sum;
}

function evaluateFn(expr: Extract<Expr, { type: "fn" }>, row: Row, peers: Row[]): Decimal {
  const values = expr.args.map((arg) => evaluate(arg, row, peers));
  if (expr.name === "percent") {
    return asDecimal(values[0] as Cell, "Percentage").div(100);
  }
  const left = asDecimal(values[0] as Cell, "Left side");
  const right = asDecimal(values[1] as Cell, "Right side");
  if (expr.name === "min") return Decimal.min(left, right);
  if (expr.name === "max") return Decimal.max(left, right);
  if (!right.isInteger() || right.lt(0) || right.gt(8)) {
    throw new FormulaEvaluationError("Rounding places must be a whole number from 0 to 8.");
  }
  return left.toDecimalPlaces(right.toNumber(), Decimal.ROUND_HALF_UP);
}

function evaluateBinary(expr: Extract<Expr, { type: "binary" }>, row: Row, peers: Row[]): Cell | boolean {
  if (expr.op === "and" || expr.op === "or") {
    const left = evaluate(expr.left, row, peers);
    if (typeof left !== "boolean") throw new FormulaEvaluationError("Condition must be yes or no.");
    if (expr.op === "and" && !left) return false;
    if (expr.op === "or" && left) return true;
    const right = evaluate(expr.right, row, peers);
    if (typeof right !== "boolean") throw new FormulaEvaluationError("Condition must be yes or no.");
    return expr.op === "and" ? left && right : left || right;
  }
  const left = evaluate(expr.left, row, peers);
  const right = evaluate(expr.right, row, peers);
  if (typeof left === "boolean" || typeof right === "boolean") {
    throw new FormulaEvaluationError("A yes/no value cannot be used in this calculation.");
  }
  if (expr.op === "=") return same(left, right);
  if (expr.op === "<>") {
    if (left === null || right === null) return false;
    return !same(left, right);
  }
  if (expr.op === ">" || expr.op === "<" || expr.op === ">=" || expr.op === "<=") {
    bothPresent(left, right);
    const l = asDecimal(left, "Left side");
    const r = asDecimal(right, "Right side");
    if (expr.op === ">") return l.gt(r);
    if (expr.op === "<") return l.lt(r);
    if (expr.op === ">=") return l.gte(r);
    return l.lte(r);
  }
  const l = asDecimal(left, "Left side");
  const r = asDecimal(right, "Right side");
  if (expr.op === "/") {
    if (r.isZero()) throw new FormulaEvaluationError("Division by zero.");
    return l.div(r);
  }
  if (expr.op === "*") return l.times(r);
  return expr.op === "+" ? l.plus(r) : l.minus(r);
}

export function displayValue(value: Cell | boolean): string {
  if (value === null) return "blank";
  if (typeof value === "boolean") return value ? "true" : "false";
  if (value instanceof Decimal) return value.toFixed();
  return value;
}
