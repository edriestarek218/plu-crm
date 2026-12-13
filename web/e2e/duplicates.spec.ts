import { expect, test } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import postgres from "postgres";

const shots = path.resolve("..", "docs", "screenshots");
const databaseUrl = "postgresql://plu:plu-dev-password@localhost:5433/plu_e2e";

async function signIn(page: import("@playwright/test").Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
}

test.beforeAll(async () => {
  const admin = postgres(databaseUrl, { max: 1 });
  try {
    const [org] = await admin<{ id: string }[]>`select app_organization_id('plu-dev') as id`;
    await admin`delete from invoice_duplicate_groups where organization_id = ${org.id} and invoice_number = 'E2E-DUP-1'`;
    await admin`delete from sales_invoices where organization_id = ${org.id} and invoice_number = 'E2E-DUP-1'`;
    await admin`insert into sales_invoices (organization_id, department, invoice_number, lead_id, order_date, subtotal, total_discount, delivery_customer_charge, amount, material_packaging_cost, actual_delivery_expense, other_direct_expenses, ososs_customer_id, source_sheet, source_row)
      values
        (${org.id}, 'Flowers', 'E2E-DUP-1', '', '2026-10-23', 3850, 462, 0, 3388, 686.82, 0, 0, 'C-E2E', 'Ossos Flowers Import — LIVE', 14),
        (${org.id}, 'Flowers', 'E2E-DUP-1', 'FL-E2E-00125', '2026-10-31', 5050, 462, 462, 4588, 1750.63, 462, 0, 'C-E2E', 'Ossos Flowers Import — LIVE', 426)`;
  } finally {
    await admin.end({ timeout: 5 });
  }
});

test("finance resolves a duplicate group with reason and evidence; sales cannot open it", async ({ page }) => {
  await mkdir(shots, { recursive: true });
  await signIn(page, "finance@plu.local", "finance-plu-dev");
  await page.goto("/finance");
  await expect(page.getByText("Unresolved duplicate groups")).toBeVisible();
  await page.goto("/finance/exceptions/duplicates");
  await expect(page.getByRole("heading", { name: "Review queue · Duplicate resolution" })).toBeVisible();
  await expect(page.getByText("Raw imported", { exact: true })).toBeVisible();
  const group = page.getByRole("region", { name: "Duplicate group Flowers E2E-DUP-1" });
  await expect(group).toBeVisible();
  await expect(group.getByText("Unresolved · blocked from approval")).toBeVisible();
  await expect(group.getByRole("row", { name: /Lead ID/ }).getByText("differs")).toBeVisible();
  await expect(group.getByRole("row", { name: /Invoice amount/ }).getByText("differs")).toBeVisible();
  await expect(group.getByRole("row", { name: /Ossos customer ID/ }).getByText("differs")).toHaveCount(0);
  await expect(group.getByText("Blocked · Duplicate invoice reference").first()).toBeVisible();
  await page.screenshot({ path: path.join(shots, "finance-duplicate-group.png"), fullPage: true });

  // Reason and evidence are required: an empty evidence field is refused by the browser, so fill both after choosing dispositions.
  const fieldsets = group.locator("fieldset");
  await fieldsets.nth(0).getByLabel("Void (invalid copy)").check();
  await fieldsets.nth(1).getByLabel("Valid record").check();
  await group.getByLabel("Resolution reason").fill("E2E fixture: row 426 carries the lead and delivery charge confirmed in Ossos.");
  await group.getByLabel("Supporting evidence").fill("Ossos order E2E-DUP-1 export");
  await group.getByRole("button", { name: "Record resolution" }).click();
  await expect(page.getByText("Resolution recorded.")).toBeVisible();
  await page.goto("/finance/exceptions/duplicates?status=resolved");
  const resolved = page.getByRole("region", { name: "Duplicate group Flowers E2E-DUP-1" });
  await expect(resolved.getByText("Resolved · valid copy awaits separate approval")).toBeVisible();
  await expect(resolved.getByRole("row", { name: /^Disposition/ }).getByText("Void (invalid copy)")).toBeVisible();
  await expect(resolved.getByRole("row", { name: /^Disposition/ }).getByText("Valid record")).toBeVisible();
  await expect(resolved.getByText("Eligible · Resolved duplicate group; this is the valid copy.")).toBeVisible();
  await page.screenshot({ path: path.join(shots, "finance-duplicate-resolved.png"), fullPage: true });

  await page.goto("/finance/exceptions/duplicates?status=open");
  await expect(page.getByRole("region", { name: "Duplicate group Flowers E2E-DUP-1" })).toHaveCount(0);

  await page.context().clearCookies();
  await signIn(page, "sales@plu.local", "sales-plu-dev");
  await page.goto("/finance/exceptions/duplicates");
  await expect(page.getByRole("heading", { name: "This workspace is closed" })).toBeVisible();
});
