export type BinaryOp = "+" | "-" | "*" | "/" | "=" | ">" | "<" | ">=" | "<=" | "<>" | "and" | "or";

export type Expr =
  | { type: "blank" }
  | { type: "number"; value: string }
  | { type: "string"; value: string }
  | { type: "field"; name: string }
  | { type: "if"; cond: Expr; then: Expr; else: Expr }
  | { type: "binary"; op: BinaryOp; left: Expr; right: Expr }
  | { type: "is_blank"; value: Expr }
  | { type: "call"; name: "count_where" | "sum_where"; args: string[] }
  | { type: "fn"; name: "min" | "max" | "round" | "percent"; args: Expr[] };

export class FormulaSyntaxError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FormulaSyntaxError";
  }
}
