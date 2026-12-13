import { describe, expect, it } from "vitest";
import { tableQueryParams } from "@/lib/table-query";
import { customerListQuery, customerTableQuery } from "./list-tables";

describe("customer segments", () => {
  it.each(["business", "individual"])("filters the %s segment and preserves it when serializing table state", (kind) => {
    const table = customerTableQuery({ kind, q: "Garden", "f.status": "active", sort: "-name" });
    expect(customerListQuery(table)).toMatchObject({ kinds: [kind], q: "Garden", statuses: ["active"] });

    const serialized = tableQueryParams({ ...table, page: 2 });
    expect(serialized.get("f.kind")).toBe(kind);
    expect(customerTableQuery(Object.fromEntries(serialized))).toEqual({ ...table, page: 2 });
  });

  it("supports the unsegmented list and canonical kind filter", () => {
    expect(customerListQuery(customerTableQuery({})).kinds).toEqual([]);
    expect(customerListQuery(customerTableQuery({ kind: "individual", "f.kind": "business" })).kinds).toEqual(["business"]);
  });
});
