import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import bcrypt from "bcryptjs";
import postgres from "postgres";
import { appDatabaseUrl } from "./index";
import {
  datasets,
  departments,
  employees,
  fields,
  formulaTestCases,
  formulaVersions,
  formulas,
  organizationMemberships,
  pageConfigs,
  permissionGrants,
  roles,
  salesInvoices,
  userRoles,
  users,
} from "./schema";
import * as schema from "./schema";
import { PUBLISHED_EXPRESSIONS } from "../formula/engine";
import { referencedFields } from "../formula/parser";
import { parseFormula } from "../formula/parser";
import { formulaDependencies } from "./schema";
import { recalculateAll } from "../invoices";
import { TENANT_GRANTS } from "../permissions";

const ORIGINAL = {
  "EQ-FIN-DUP-001": '=IF(A2:A3000="","",COUNTIF(A2:A3000,A2:A3000))',
  "EQ-FIN-GP-001":
    '=IF(A2:A3000="","",IF((G2:G3000="")+(H2:H3000="")+(N2:N3000="")+(O2:O3000=""),"",G2:G3000-H2:H3000-N2:N3000-O2:O3000))',
  "EQ-FIN-STATUS-001":
    '=IF(A2:A3000="","",IF(K2:K3000>1,"DUPLICATE INVOICE",IF(B2:B3000="","MISSING LEAD ID",IF((G2:G3000="")+(H2:H3000="")+(N2:N3000="")+(O2:O3000=""),"INCOMPLETE DIRECT COSTS",IF(L2:L3000<0,"NEGATIVE GP — REVIEW","READY")))))',
} as const;

const sql = postgres(appDatabaseUrl(), { max: 1 });
const db = drizzle(sql, { schema });

const ACCOUNTS = [
  ["owner@plu.local", "Owner", "owner-plu-dev", "owner"],
  ["finance@plu.local", "Finance", "finance-plu-dev", "finance"],
  ["sales@plu.local", "Sales", "sales-plu-dev", "sales"],
  ["marketing@plu.local", "Marketing", "marketing-plu-dev", "marketing"],
  ["manager@plu.local", "Manager", "manager-plu-dev", "manager"],
  ["support@plu.local", "Customer Support", "support-plu-dev", "customer_support"],
  ["employee@plu.local", "Employee", "employee-plu-dev", "employee"],
  ["salesmanager@plu.local", "Sales Manager", "salesmanager-plu-dev", "sales_manager"],
  ["opsmanager@plu.local", "Operations Manager", "opsmanager-plu-dev", "operations_manager"],
  ["opsmember@plu.local", "Operations Member", "opsmember-plu-dev", "operations_member"],
  ["admin@plu.local", "Platform Administrator", "admin-plu-dev", "platform_administrator"],
  ["tech@plu.local", "ScorTech Technical", "tech-plu-dev", "scortech_technical"],
] as const;

async function bindDevOrg() {
  const rows = await sql<{ id: string }[]>`select app_organization_id('plu-dev') as id`;
  const id = rows[0]?.id;
  if (!id) throw new Error("plu-dev organization is missing. Run migrations first.");
  await sql`select set_config('app.current_org', ${id}, false)`;
  return id;
}

async function ensureAccounts(orgId: string) {
  const roleRows = await db.select().from(roles);
  const roleId = Object.fromEntries(roleRows.map((role) => [role.code, role.id]));
  const [flowers] = await db.select().from(departments).where(eq(departments.key, "flowers")).limit(1);
  for (const [email, name, password, role] of ACCOUNTS) {
    const [found] = await db.select().from(users).where(eq(users.email, email)).limit(1);
    const user =
      found ??
      (
        await db
          .insert(users)
          .values({ email, name, passwordHash: await bcrypt.hash(password, 10) })
          .returning()
      )[0];
    if (roleId[role]) {
      await db.insert(userRoles).values({ userId: user.id, roleId: roleId[role] }).onConflictDoNothing();
    }
    if (role === "platform_administrator") continue;
    await db.insert(organizationMemberships).values({ organizationId: orgId, userId: user.id }).onConflictDoNothing();
    if (role === "scortech_technical") continue;
    const grants = TENANT_GRANTS[role];
    if (grants?.length && roleId[role]) {
      await db.insert(permissionGrants).values(
        grants.map(([resource, action]) => ({ organizationId: orgId, roleId: roleId[role], resource, action })),
      ).onConflictDoNothing();
    }
    const existingEmployee = await db.select().from(employees).where(eq(employees.userId, user.id)).limit(1);
    if (existingEmployee.length === 0) {
      await db.insert(employees).values({
        organizationId: orgId,
        userId: user.id,
        departmentId: flowers?.id,
        displayName: name,
        confidential: role === "owner",
      });
    }
  }
}

async function main() {
  const orgId = await bindDevOrg();
  await ensureAccounts(orgId);
  const existing = await db.select().from(datasets).where(eq(datasets.key, "sales_invoice")).limit(1);
  if (existing.length > 0) {
    console.log("Accounts ensured. Invoice dataset already present.");
    await sql.end();
    return;
  }

  const [dataset] = await db
    .insert(datasets)
    .values({ key: "sales_invoice", name: "Sales invoices" })
    .returning();

  const fieldDefs = [
    ["department", "text", "context", "Department", "Flowers or Events, taken from the source sheet.", 10, true],
    ["invoice_number", "text", "imported", "Invoice Number", "Imported from column A.", 20, true],
    ["lead_id", "text", "imported", "Lead ID", "Imported from column B. Blank is allowed.", 30, false],
    ["order_date", "date", "imported", "Order Date", "Imported from column C.", 40, false],
    ["subtotal", "decimal", "imported", "subtotal", "Imported from column D. Not used by gross profit.", 50, false],
    ["total_discount", "decimal", "imported", "total_discount", "Imported from column E. Not used by gross profit.", 60, false],
    ["delivery_customer_charge", "decimal", "imported", "delivery_cost (customer charge)", "Imported from column F. Not used by gross profit.", 70, false],
    ["amount", "decimal", "imported", "amount", "Imported from column G. A gross-profit input.", 80, false],
    ["material_packaging_cost", "decimal", "imported", "total_cost (materials + packaging)", "Imported from column H.", 90, false],
    ["ososs_provisional_net_profit", "decimal", "imported", "Imported provisional net", "Imported figure from column I. Not the calculated GP. The spreadsheet header stays in the import profile.", 100, false],
    ["ososs_customer_id", "text", "imported", "External customer ID", "Imported customer reference from column J. The spreadsheet header stays in the import profile.", 110, false],
    ["duplicate_count", "integer", "calculated", "Duplicate count (Auto)", "Rows with this invoice number in the same department.", 120, false],
    ["calculated_gp", "decimal", "calculated", "Calculated GP (Auto)", "amount − material cost − actual delivery − other direct expenses.", 130, false],
    ["exception_status", "text", "calculated", "Exception / Review (Auto)", "Duplicate, missing lead, incomplete costs, negative GP, or ready.", 140, false],
    ["actual_delivery_expense", "decimal", "manual", "Actual delivery expense", "Entered by finance. Blank stays blank. Zero is a real zero.", 150, false],
    ["other_direct_expenses", "decimal", "manual", "Other direct expenses", "Entered by finance. Blank stays blank. Zero is a real zero.", 160, false],
  ] as const;

  await db.insert(fields).values(
    fieldDefs.map(([key, dataType, sourceKind, label, description, sortOrder, required]) => ({
      datasetId: dataset.id,
      key,
      dataType,
      sourceKind,
      label,
      description,
      sortOrder,
      required,
    })),
  );

  await db.insert(pageConfigs).values({
    pageKey: "finance.sales-invoices",
    datasetId: dataset.id,
    title: "Sales invoices",
  });

  const formulaDefs = [
    ["EQ-FIN-DUP-001", "Duplicate count", "Count of the same invoice number inside one department.", "duplicate_count", "K2"],
    ["EQ-FIN-GP-001", "Calculated gross profit", "Amount minus material cost, actual delivery, and other direct expenses.", "calculated_gp", "L2"],
    ["EQ-FIN-STATUS-001", "Exception status", "Review label in the workbook’s priority order.", "exception_status", "M2"],
  ] as const;

  for (const [key, name, description, output, cell] of formulaDefs) {
    const [formula] = await db
      .insert(formulas)
      .values({
        datasetId: dataset.id,
        key,
        name,
        description,
        outputFieldKey: output,
        status: "published",
      })
      .returning();
    const expression = PUBLISHED_EXPRESSIONS[key];
    const [version] = await db
      .insert(formulaVersions)
      .values({
        formulaId: formula.id,
        version: 1,
        expression,
        originalFormula: ORIGINAL[key],
        sourceWorkbook: "P&L — Finance Operations — LIVE.xlsx",
        sourceSheet: "Ossos Flowers Import — LIVE and Ossos Events Import — LIVE",
        sourceCell: cell,
        status: "published",
      })
      .returning();
    await db.update(formulas).set({ publishedVersionId: version.id }).where(eq(formulas.id, formula.id));
    const refs = referencedFields(parseFormula(expression));
    if (refs.length) {
      await db.insert(formulaDependencies).values(refs.map((fieldKey) => ({ versionId: version.id, fieldKey })));
    }
  }

  const stored = await db.select().from(formulas);
  const byKey = Object.fromEntries(stored.map((formula) => [formula.key, formula.id]));
  await db.insert(formulaTestCases).values([
    {
      formulaId: byKey["EQ-FIN-GP-001"],
      description: "Ready invoice",
      expectedOutput: "550",
      inputs: { row: { department: "Flowers", invoice_number: "A", lead_id: "L", amount: "1000", material_packaging_cost: "400", actual_delivery_expense: "50", other_direct_expenses: "0" } },
    },
    {
      formulaId: byKey["EQ-FIN-GP-001"],
      description: "Blank delivery stays blank",
      expectedOutput: "blank",
      inputs: { row: { department: "Flowers", invoice_number: "A", lead_id: "L", amount: "1000", material_packaging_cost: "400", actual_delivery_expense: null, other_direct_expenses: "0" } },
    },
    {
      formulaId: byKey["EQ-FIN-GP-001"],
      description: "Zero delivery is subtracted",
      expectedOutput: "600",
      inputs: { row: { department: "Flowers", invoice_number: "A", lead_id: "L", amount: "1000", material_packaging_cost: "400", actual_delivery_expense: "0", other_direct_expenses: "0" } },
    },
    {
      formulaId: byKey["EQ-FIN-GP-001"],
      description: "Excel float residue resolves to the exact decimal",
      expectedOutput: "5783.092",
      inputs: { row: { department: "Flowers", invoice_number: "A", lead_id: "L", amount: "7676.8", material_packaging_cost: "1473.708", actual_delivery_expense: "420", other_direct_expenses: "0" } },
    },
    {
      formulaId: byKey["EQ-FIN-STATUS-001"],
      description: "Duplicate wins over a blank lead and a negative GP",
      expectedOutput: "DUPLICATE INVOICE",
      inputs: {
        row: { department: "Flowers", invoice_number: "D", lead_id: null, amount: "100", material_packaging_cost: "10", actual_delivery_expense: "0", other_direct_expenses: "0" },
        peers: [
          { department: "Flowers", invoice_number: "D", lead_id: "L", amount: "100", material_packaging_cost: "150", actual_delivery_expense: "20", other_direct_expenses: "0" },
          { department: "Flowers", invoice_number: "D", lead_id: null, amount: "100", material_packaging_cost: "10", actual_delivery_expense: "0", other_direct_expenses: "0" },
        ],
      },
    },
    {
      formulaId: byKey["EQ-FIN-STATUS-001"],
      description: "Missing lead",
      expectedOutput: "MISSING LEAD ID",
      inputs: { row: { department: "Flowers", invoice_number: "B", lead_id: null, amount: "800", material_packaging_cost: "100", actual_delivery_expense: "0", other_direct_expenses: "0" } },
    },
    {
      formulaId: byKey["EQ-FIN-STATUS-001"],
      description: "Negative GP",
      expectedOutput: "NEGATIVE GP — REVIEW",
      inputs: { row: { department: "Flowers", invoice_number: "C", lead_id: "L", amount: "100", material_packaging_cost: "150", actual_delivery_expense: "20", other_direct_expenses: "0" } },
    },
    {
      formulaId: byKey["EQ-FIN-DUP-001"],
      description: "Same invoice in another department is not a duplicate",
      expectedOutput: "1",
      inputs: {
        row: { department: "Events", invoice_number: "A", lead_id: "E", amount: "9000", material_packaging_cost: "4000", actual_delivery_expense: "0", other_direct_expenses: "0" },
        peers: [
          { department: "Flowers", invoice_number: "A", lead_id: "L", amount: "1000", material_packaging_cost: "400", actual_delivery_expense: "50", other_direct_expenses: "0" },
          { department: "Events", invoice_number: "A", lead_id: "E", amount: "9000", material_packaging_cost: "4000", actual_delivery_expense: "0", other_direct_expenses: "0" },
        ],
      },
    },
    {
      formulaId: byKey["EQ-FIN-STATUS-001"],
      description: "Incomplete costs",
      expectedOutput: "INCOMPLETE DIRECT COSTS",
      inputs: { row: { department: "Flowers", invoice_number: "E", lead_id: "L", amount: "500", material_packaging_cost: "100", actual_delivery_expense: null, other_direct_expenses: "0" } },
    },
  ]);

  if (process.env.PLU_SEED_FIXTURES === "1") await db.insert(salesInvoices).values([
    invoice("Flowers", "#INV-SAMPLE-100", "FL-SAMPLE-01", "2026-10-10", "1200", "200", "50", "1000", "400", "600", "1001", "50", "0", 2),
    invoice("Flowers", "#INV-SAMPLE-200", null, "2026-10-11", "800", "0", "0", "800", "100", "700", "1002", "0", "0", 3),
    invoice("Flowers", "#INV-SAMPLE-300", "FL-SAMPLE-02", "2026-10-12", "100", "0", "20", "100", "150", "-50", "1003", "20", "0", 4),
    invoice("Flowers", "#INV-SAMPLE-300", null, "2026-10-12", "100", "0", "0", "100", "10", "90", "1004", "0", "0", 5),
    invoice("Flowers", "#INV-SAMPLE-400", "FL-SAMPLE-03", "2026-10-13", "500", "0", "0", "500", "100", "400", "1005", null, "0", 6),
    invoice("Events", "#INV-SAMPLE-100", "EV-SAMPLE-01", "2026-10-14", "9000", "0", "0", "9000", "4000", "5000", "2001", "0", "0", 2),
    invoice("Flowers", "#INV-SAMPLE-500", "FL-SAMPLE-04", "2026-10-15", "7676.8", "0", "420", "7676.8", "1473.708", "6203.092", "1006", "420", "0", 7),
  ]);

  if (process.env.PLU_SEED_FIXTURES === "1") await recalculateAll(db);
  console.log("Seeded PLU.");
  await sql.end();
}

function invoice(
  department: string,
  invoiceNumber: string,
  leadId: string | null,
  orderDate: string,
  subtotal: string,
  totalDiscount: string,
  deliveryCustomerCharge: string,
  amount: string,
  materialPackagingCost: string,
  provisional: string,
  customerId: string,
  actual: string | null,
  other: string,
  sourceRow: number,
) {
  return {
    department,
    invoiceNumber,
    leadId,
    orderDate,
    subtotal,
    totalDiscount,
    deliveryCustomerCharge,
    amount,
    materialPackagingCost,
    osossProvisionalNetProfit: provisional,
    osossCustomerId: customerId,
    actualDeliveryExpense: actual,
    otherDirectExpenses: other,
    sourceSheet: department === "Flowers" ? "Ossos Flowers Import — LIVE" : "Ossos Events Import — LIVE",
    sourceRow,
  };
}

main().catch(async (error) => {
  console.error(error);
  await sql.end();
  process.exit(1);
});
