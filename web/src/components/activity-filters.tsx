"use client";

import { SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import type { ActivityFilters as Filters } from "@/server/analytics/crm-activity";

type Choice = { id: string; name: string };

export function ActivityFilters({ period, presets, filters, departments, employees, canFilter }: {
  period: string;
  presets: { key: string; label: string }[];
  filters: Filters;
  departments: Choice[];
  employees: Choice[];
  canFilter: boolean;
}) {
  const [range, setRange] = useState(period);
  const department = departments.find(({ id }) => id === filters.department);
  const employee = employees.find(({ id }) => id === filters.employee);
  const scope = [department?.name, employee?.name].filter(Boolean).join(" · ");

  return (
    <form className="crm-home-filter" method="get" action="/">
      <label>Period
        <select name="range" value={range} onChange={(event) => setRange(event.target.value)}>
          {presets.map(({ key, label }) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>
      {range === "custom" ? (
        <div className="crm-home-filter-fields">
          <label>From<input type="date" name="from" defaultValue={filters.from} required /></label>
          <label>Through<input type="date" name="to" defaultValue={filters.to} required /></label>
        </div>
      ) : null}
      {canFilter && (departments.length > 0 || employees.length > 0) ? (
        <details className="crm-home-filter-scope" open={Boolean(scope) || undefined}>
          <summary><SlidersHorizontal aria-hidden="true" /> Filters{scope ? <span> · {scope}</span> : null}</summary>
          <div className="crm-home-filter-fields">
            {departments.length ? (
              <label>Department<select name="department" defaultValue={department?.id ?? ""}>
                <option value="">All departments</option>
                {departments.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
              </select></label>
            ) : null}
            {employees.length ? (
              <label>Employee<select name="employee" defaultValue={employee?.id ?? ""}>
                <option value="">All employees</option>
                {employees.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
              </select></label>
            ) : null}
          </div>
        </details>
      ) : null}
      <button className="btn" type="submit">Apply</button>
    </form>
  );
}
