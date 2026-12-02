"use client";

import { useState } from "react";

const INSERTS = [
  { label: "Add", token: "+" },
  { label: "Subtract", token: "-" },
  { label: "Multiply", token: "*" },
  { label: "Divide", token: "/" },
  { label: "Equals", token: "=" },
  { label: "Greater", token: ">" },
  { label: "Less", token: "<" },
  { label: "And", token: "and" },
  { label: "Or", token: "or" },
  { label: "Is blank", token: "is blank" },
  { label: "If", token: "if" },
  { label: "Then", token: "then" },
  { label: "Else", token: "else" },
  { label: "Blank", token: "blank" },
  { label: "Minimum", token: "min(, )" },
  { label: "Maximum", token: "max(, )" },
  { label: "Round", token: "round(, 2)" },
  { label: "Percent of points", token: "percent()" },
  { label: "Count matches", token: "count_where()" },
  { label: "Sum matches", token: "sum_where()" },
];

export function ExpressionBuilder({
  fields,
  defaultValue,
}: {
  fields: { key: string; label: string }[];
  defaultValue: string;
}) {
  const [value, setValue] = useState(defaultValue);
  const [fieldKey, setFieldKey] = useState(fields[0]?.key ?? "");

  function insert(token: string) {
    setValue((current) => (current.trim() ? `${current.trim()} ${token}` : token));
  }

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1 text-sm">
          Input field
          <select
            aria-label="Input field"
            value={fieldKey}
            onChange={(event) => setFieldKey(event.target.value)}
            className="rounded-md border border-line bg-white px-2 py-2"
          >
            {fields.map((field) => (
              <option key={field.key} value={field.key}>
                {field.label}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="rounded-md border border-line bg-surface px-3 py-2 text-sm" onClick={() => fieldKey && insert(fieldKey)}>
          Insert field
        </button>
      </div>
      <div className="flex flex-wrap gap-2">
        {INSERTS.map((item) => (
          <button key={item.label} type="button" className="rounded-md border border-line bg-white px-2 py-1 text-xs" onClick={() => insert(item.token)}>
            {item.label}
          </button>
        ))}
      </div>
      <label className="grid gap-1 text-sm">
        Expression
        <textarea
          name="expression"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          rows={6}
          className="rounded-md border border-line bg-white p-3 font-mono text-sm"
        />
      </label>
    </div>
  );
}
