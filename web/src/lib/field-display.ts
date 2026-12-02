import { formatDecimal } from "./format";

/**
 * Percentage columns store percentage points at numeric(18,4).
 * 12.5% is stored as 12.5000 and shown as 12.5%. The fraction 0.125 is a different value.
 * Excel percent-formatted cells are converted to points on import. This display only adds the suffix.
 */
export function displayFieldText(dataType: string, raw: string | null | undefined) {
  if (raw === null || raw === undefined || raw === "") return "";
  if (dataType === "percentage") {
    const number = formatDecimal(raw);
    return number === "" ? "" : `${number}%`;
  }
  if (dataType === "decimal" || dataType === "currency" || dataType === "integer") return formatDecimal(raw);
  if (dataType === "boolean") return raw === "true" ? "Yes" : raw === "false" ? "No" : raw;
  return raw;
}

export function editableFieldText(dataType: string, raw: string | null | undefined) {
  if (raw === null || raw === undefined || raw === "") return "";
  if (dataType === "decimal" || dataType === "currency" || dataType === "percentage" || dataType === "integer") return formatDecimal(raw);
  return raw;
}
