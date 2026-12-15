import Link from "next/link";
import { FormDrawer } from "@/components/form-drawer";
import { CustomerForm } from "@/components/customer-form";
import { createCustomerAction } from "@/app/crm-actions";
import { redirect } from "next/navigation";
import { getSession } from "@/server/auth";
import { canReadCustomers, customerChoices, listCustomers, seesAllCustomers } from "@/server/crm/customers";
import { listGroups } from "@/server/crm/groups";
import { customerCells, customerListQuery, customerTableQuery } from "@/server/crm/list-tables";
import { hasGrant } from "@/server/access";
import { listTableViews } from "@/server/table-views";
import { DataTable, type TableColumn } from "@/components/data-table";
import { PageHeader } from "@/components/page-header";
import { tableQueryParams } from "@/lib/table-query";

const CUSTOMER_SEGMENTS = [
  { kind: "", label: "All customers" },
  { kind: "individual", label: "Individuals" },
  { kind: "business", label: "B2B businesses" },
] as const;

export default async function CustomersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (!canReadCustomers(session)) redirect("/denied");
  const params = await searchParams;
  const table = customerTableQuery(params);
  const listQuery = customerListQuery(table);
  const kinds = new Set(listQuery.kinds?.filter((kind) => kind === "individual" || kind === "business"));
  const activeKind = kinds.size === 1 ? [...kinds][0] : "";
  const segmentFilters = { ...table.filters };
  delete segmentFilters.kind;
  const [listed, choices, views, groups] = await Promise.all([
    listCustomers(session, listQuery),
    customerChoices(session),
    listTableViews(session, "crm.customers"),
    listGroups(session),
  ]);
  if (!listed) redirect("/denied");
  const error = typeof params.error === "string" ? params.error : "";
  const canWrite = hasGrant(session, "crm.customers", "write");
  const canExport = hasGrant(session, "crm.customers", "export");
  const columns: TableColumn[] = [
    { key: "name", label: "Name", filter: "text", width: 220 },
    { key: "kind", label: "Kind", filter: "select", width: 130, options: [{ value: "individual", label: "Individual" }, { value: "business", label: "Business" }] },
    { key: "status", label: "Status", kind: "status", filter: "select", width: 130, options: [{ value: "active", label: "Active" }, { value: "inactive", label: "Inactive" }] },
    { key: "email", label: "Email", filter: "text", width: 220 },
    { key: "phone", label: "Phone", filter: "text", width: 160 },
    { key: "updated", label: "Updated", kind: "date", filter: "date", width: 140, hidden: true },
    ...listed.columns.map((column) => ({ key: `f:${column.id}`, label: column.label, sortable: false, width: 160 })),
    ...(seesAllCustomers(session) ? [{ key: "assigned", label: "Assigned employee", filter: "select" as const, filterOnly: true, options: choices.employees.map((person) => ({ value: person.id, label: person.displayName })) }] : []),
    { key: "department", label: "Department", filter: "select", filterOnly: true, options: choices.departments.map((department) => ({ value: department.id, label: department.name })) },
    { key: "group", label: "Group", filter: "select", filterOnly: true, options: groups.map((group) => ({ value: group.id, label: group.name })) },
    { key: "archived", label: "Archived", filter: "select", filterOnly: true, options: [{ value: "yes", label: "Show archived only" }] },
  ];
  return (
    <main className="mx-auto max-w-6xl">
      <PageHeader
        title="Customers"
        description="Browse individual and business customers."
        actions={canWrite ? <><Link className="btn" data-variant="quiet" href="/crm/customers/duplicates">Duplicates</Link><Link className="btn" data-variant="quiet" href="/crm/customers/groups">Groups</Link><FormDrawer label="Create customer"><CustomerForm action={createCustomerAction} employees={choices.employees} departments={choices.departments} submitLabel="Create customer" /></FormDrawer></> : null}
      />
      <nav className="mb-4 flex flex-wrap gap-2" aria-label="Customer segments">
        {CUSTOMER_SEGMENTS.map(({ kind, label }) => {
          const query = tableQueryParams({ ...table, filters: segmentFilters, page: 1 }, { kind });
          const active = kind === activeKind;
          return (
            <Link key={kind} href={query.size ? `/crm/customers?${query}` : "/crm/customers"} aria-current={active ? "page" : undefined} scroll={false} className="btn" data-variant={active ? undefined : "quiet"}>
              {label}
            </Link>
          );
        })}
      </nav>
      {error ? <p className="notice mb-4" data-tone="error">{error}</p> : null}
      <DataTable
        viewKey="crm.customers"
        views={views}
        drawerTitle="Customer"
        emptyMessage={table.q || Object.keys(table.filters).length ? "No customers match your filters." : "No customers yet."}
        server={{ query: table, total: listed.total }}
        selectable={canExport}
        columns={columns}
        rows={listed.rows.map((customer) => ({ id: customer.id, href: `/crm/customers/${customer.id}`, cells: customerCells(listed, customer) }))}
        exportConfig={canExport ? { mode: "server", href: "/crm/customers/export", formats: ["xlsx", "csv"] } : undefined}
      />
    </main>
  );
}
