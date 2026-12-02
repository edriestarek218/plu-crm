import { type Expr, FormulaSyntaxError } from "./ast";

type Token =
  | { type: "ident"; value: string }
  | { type: "number"; value: string }
  | { type: "string"; value: string }
  | { type: "symbol"; value: string };

const KEYWORDS = new Set([
  "if",
  "then",
  "else",
  "blank",
  "is",
  "and",
  "or",
  "not",
  "count_where",
  "sum_where",
  "min",
  "max",
  "round",
  "percent",
]);

function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (ch === " " || ch === "\n" || ch === "\t" || ch === "\r") {
      i += 1;
      continue;
    }
    if (ch === '"') {
      i += 1;
      let value = "";
      while (i < input.length && input[i] !== '"') {
        if (input[i] === "\\") {
          i += 1;
          if (i >= input.length) throw new FormulaSyntaxError("Unclosed string.");
        }
        value += input[i];
        i += 1;
      }
      if (input[i] !== '"') throw new FormulaSyntaxError("Unclosed string.");
      i += 1;
      tokens.push({ type: "string", value });
      continue;
    }
    if (/[0-9]/.test(ch) || (ch === "." && /[0-9]/.test(input[i + 1] ?? ""))) {
      const start = i;
      i += 1;
      while (i < input.length && /[0-9.]/.test(input[i])) i += 1;
      const value = input.slice(start, i);
      if (!/^\d+(\.\d+)?$/.test(value)) throw new FormulaSyntaxError(`Invalid number ${value}.`);
      tokens.push({ type: "number", value });
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      const start = i;
      i += 1;
      while (i < input.length && /[A-Za-z0-9_]/.test(input[i])) i += 1;
      tokens.push({ type: "ident", value: input.slice(start, i) });
      continue;
    }
    if ((ch === ">" || ch === "<") && input[i + 1] === "=") {
      tokens.push({ type: "symbol", value: `${ch}=` });
      i += 2;
      continue;
    }
    if (ch === "<" && input[i + 1] === ">") {
      tokens.push({ type: "symbol", value: "<>" });
      i += 2;
      continue;
    }
    if ("()+-,=><*/".includes(ch)) {
      tokens.push({ type: "symbol", value: ch });
      i += 1;
      continue;
    }
    throw new FormulaSyntaxError(`Unexpected character “${ch}”.`);
  }
  return tokens;
}

export function parseFormula(input: string): Expr {
  const tokens = tokenize(input);
  let index = 0;

  function peek(): Token | undefined {
    return tokens[index];
  }

  function eat(type: Token["type"], value?: string): Token {
    const token = peek();
    if (!token || token.type !== type || (value !== undefined && token.value !== value)) {
      throw new FormulaSyntaxError(
        `Expected ${value ?? type} and found ${token ? `${token.type} ${token.value}` : "the end"}.`,
      );
    }
    index += 1;
    return token;
  }

  function parseIf(): Expr {
    const token = peek();
    if (token?.type === "ident" && token.value === "if") {
      index += 1;
      const cond = parseOr();
      eat("ident", "then");
      const thenExpr = parseIf();
      eat("ident", "else");
      const elseExpr = parseIf();
      return { type: "if", cond, then: thenExpr, else: elseExpr };
    }
    return parseOr();
  }

  function parseOr(): Expr {
    let left = parseAnd();
    while (peek()?.type === "ident" && peek()?.value === "or") {
      index += 1;
      left = { type: "binary", op: "or", left, right: parseAnd() };
    }
    return left;
  }

  function parseAnd(): Expr {
    let left = parseComparison();
    while (peek()?.type === "ident" && peek()?.value === "and") {
      index += 1;
      left = { type: "binary", op: "and", left, right: parseComparison() };
    }
    return left;
  }

  function parseComparison(): Expr {
    const left = parseSum();
    const token = peek();
    if (token?.type === "ident" && token.value === "is") {
      index += 1;
      eat("ident", "blank");
      return { type: "is_blank", value: left };
    }
    if (token?.type === "symbol" && ["=", ">", "<", ">=", "<=", "<>"].includes(token.value)) {
      index += 1;
      return { type: "binary", op: token.value as "=" | ">" | "<" | ">=" | "<=" | "<>", left, right: parseSum() };
    }
    return left;
  }

  function parseSum(): Expr {
    let left = parseProduct();
    while (peek()?.type === "symbol" && (peek()?.value === "+" || peek()?.value === "-")) {
      const op = peek()!.value as "+" | "-";
      index += 1;
      left = { type: "binary", op, left, right: parseProduct() };
    }
    return left;
  }

  function parseProduct(): Expr {
    let left = parseUnary();
    while (peek()?.type === "symbol" && (peek()?.value === "*" || peek()?.value === "/")) {
      const op = peek()!.value as "*" | "/";
      index += 1;
      left = { type: "binary", op, left, right: parseUnary() };
    }
    return left;
  }

  function parseUnary(): Expr {
    if (peek()?.type === "symbol" && peek()?.value === "-") {
      index += 1;
      const value = parseUnary();
      return { type: "binary", op: "-", left: { type: "number", value: "0" }, right: value };
    }
    return parsePrimary();
  }

  function parsePrimary(): Expr {
    const token = peek();
    if (!token) throw new FormulaSyntaxError("Unexpected end of formula.");
    if (token.type === "symbol" && token.value === "(") {
      index += 1;
      const expr = parseIf();
      eat("symbol", ")");
      return expr;
    }
    if (token.type === "number") {
      index += 1;
      return { type: "number", value: token.value };
    }
    if (token.type === "string") {
      index += 1;
      return { type: "string", value: token.value };
    }
    if (token.type === "ident" && token.value === "blank") {
      index += 1;
      return { type: "blank" };
    }
    if (token.type === "ident" && tokens[index + 1]?.type === "symbol" && tokens[index + 1]?.value === "(") {
      return parseCall(token.value);
    }
    if (token.type === "ident") {
      if (KEYWORDS.has(token.value)) {
        throw new FormulaSyntaxError(`“${token.value}” cannot be used as a field here.`);
      }
      index += 1;
      return { type: "field", name: token.value };
    }
    throw new FormulaSyntaxError(`Unexpected ${token.value}.`);
  }

  function parseCall(name: string): Expr {
    index += 1;
    eat("symbol", "(");
    if (name === "count_where" || name === "sum_where") {
      const args: string[] = [];
      if (!(peek()?.type === "symbol" && peek()?.value === ")")) {
        args.push(eat("ident").value);
        while (peek()?.type === "symbol" && peek()?.value === ",") {
          index += 1;
          args.push(eat("ident").value);
        }
      }
      eat("symbol", ")");
      if (name === "count_where" && args.length === 0) throw new FormulaSyntaxError("count_where needs at least one field.");
      if (name === "sum_where" && args.length < 2) {
        throw new FormulaSyntaxError("sum_where needs a value field and at least one field to match.");
      }
      if (args.some((arg) => KEYWORDS.has(arg))) throw new FormulaSyntaxError(`${name} arguments must be field names.`);
      return { type: "call", name, args };
    }
    if (name === "min" || name === "max" || name === "round" || name === "percent") {
      const args: Expr[] = [];
      if (!(peek()?.type === "symbol" && peek()?.value === ")")) {
        args.push(parseIf());
        while (peek()?.type === "symbol" && peek()?.value === ",") {
          index += 1;
          args.push(parseIf());
        }
      }
      eat("symbol", ")");
      const expected = name === "percent" ? 1 : 2;
      if (args.length !== expected) {
        throw new FormulaSyntaxError(`${name} needs ${expected === 1 ? "one value" : "two values"}.`);
      }
      return { type: "fn", name, args };
    }
    throw new FormulaSyntaxError(`“${name}” is not an available calculation.`);
  }

  const expr = parseIf();
  if (index !== tokens.length) {
    throw new FormulaSyntaxError(`Unexpected ${tokens[index].value}.`);
  }
  return expr;
}

export function referencedFields(expr: Expr): string[] {
  const names = new Set<string>();
  function walk(node: Expr) {
    switch (node.type) {
      case "field":
        names.add(node.name);
        break;
      case "if":
        walk(node.cond);
        walk(node.then);
        walk(node.else);
        break;
      case "binary":
        walk(node.left);
        walk(node.right);
        break;
      case "is_blank":
        walk(node.value);
        break;
      case "call":
        node.args.forEach((arg) => names.add(arg));
        break;
      case "fn":
        node.args.forEach(walk);
        break;
      default:
        break;
    }
  }
  walk(expr);
  return [...names];
}

export function usesPercent(expr: Expr): boolean {
  if (expr.type === "fn" && expr.name === "percent") return true;
  if (expr.type === "if") return usesPercent(expr.cond) || usesPercent(expr.then) || usesPercent(expr.else);
  if (expr.type === "binary") return usesPercent(expr.left) || usesPercent(expr.right);
  if (expr.type === "is_blank") return usesPercent(expr.value);
  if (expr.type === "fn") return expr.args.some(usesPercent);
  return false;
}
