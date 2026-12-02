export function formatDecimal(value: string | null | undefined) {
  if (value === null || value === undefined || value === "") return "";
  const negative = value.trim().startsWith("-");
  const unsigned = value.trim().replace(/^-/, "");
  const [whole, fraction = ""] = unsigned.split(".");
  const trimmed = fraction.replace(/0+$/, "");
  const body = trimmed ? `${whole}.${trimmed}` : whole;
  return negative ? `-${body}` : body;
}

export function csvCell(value: string) {
  const guarded = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${guarded.replaceAll('"', '""')}"`;
}
