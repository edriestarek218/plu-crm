import { and, desc, eq, inArray } from "drizzle-orm";
import { hasGrant, type Session } from "../access";
import { customers, externalOrderRefs, salesInvoices } from "../db/schema";
import { excludedDispositionSql } from "../finance/duplicates";
import { currentDb, withTenant } from "../tenant";
import { customerInScope } from "./addresses";

/**
 * Order references and approved invoices for a customer and every customer merged into it.
 * `invoices` is null (not empty) when the caller cannot read finance invoices.
 */
export async function customerCommerce(session: Session, customerId: string) {
  if (!session.organizationId || !hasGrant(session, "crm.customers", "read")) return null;
  return withTenant(session, async () => {
    if (!(await customerInScope(session, customerId))) return null;
    const merged = await currentDb().select({ id: customers.id }).from(customers).where(eq(customers.mergedIntoId, customerId));
    const ids = [customerId, ...merged.map((row) => row.id)];
    const orders = hasGrant(session, "sales.orders", "read")
      ? await currentDb().select().from(externalOrderRefs).where(inArray(externalOrderRefs.customerId, ids)).orderBy(desc(externalOrderRefs.orderDate), desc(externalOrderRefs.createdAt)).limit(200)
      : null;
    const invoices = hasGrant(session, "finance.invoices", "read")
      ? await currentDb().select({
          id: salesInvoices.id,
          invoiceNumber: salesInvoices.invoiceNumber,
          invoiceDate: salesInvoices.invoiceDate,
          department: salesInvoices.department,
          amount: salesInvoices.amount,
        }).from(salesInvoices)
          .where(and(inArray(salesInvoices.customerId, ids), eq(salesInvoices.reviewState, "approved"), excludedDispositionSql))
          .orderBy(desc(salesInvoices.invoiceDate)).limit(200)
      : null;
    return { orders, invoices };
  });
}
