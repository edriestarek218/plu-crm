import { expect, test, type Page } from "@playwright/test";

async function signIn(page: Page, role: "owner" | "finance" | "sales") {
  await page.goto("/login");
  await page.getByLabel("Email").fill(`${role}@plu.local`);
  await page.getByLabel("Password").fill(`${role}-plu-dev`);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => url.pathname !== "/login");
}

test("owner can open CRM work from both dashboards without inline detail tables", async ({ page }) => {
  await signIn(page, "owner");
  await expect(page).toHaveURL(/\/owner$/);
  const inbox = page.getByRole("banner").getByRole("link", { name: "Unified Inbox" });
  await expect(inbox).toBeVisible();
  await expect(inbox).toHaveAttribute("href", "/crm/inbox");
  await expect(page.getByRole("link", { name: "Open month-end" })).toHaveAttribute("href", "/owner/month-end");
  await expect(page.getByRole("link", { name: "Open payroll" })).toHaveAttribute("href", "/owner/payroll");
  await expect(page.getByRole("main").locator("table.directory-table")).toHaveCount(0);

  await page.getByRole("link", { name: "View CRM dashboard" }).click();
  const overview = page.getByRole("region", { name: "At a glance" });
  await expect(overview.getByRole("link", { name: /Open conversations/ })).toHaveAttribute("href", "/crm/inbox?view=new_open");
  await expect(page.getByRole("link", { name: "Open supervision" })).toHaveAttribute("href", "/admin/supervision");
  await expect(page.getByRole("main").getByRole("table")).toHaveCount(0);
  await expect(page.getByText("Exceptions detected", { exact: true })).toHaveCount(0);
  const ledger = page.getByRole("region", { name: "Invoice ledger" });
  await expect(ledger.getByRole("link", { name: /Duplicate invoice/ })).toHaveAttribute("href", "/finance/invoices?status=DUPLICATE%20INVOICE");
  await expect(ledger.getByRole("link", { name: "Finance reports" })).toHaveAttribute("href", "/finance/reports");
  await overview.getByRole("link", { name: /Open tickets/ }).click();
  await expect(page.getByRole("combobox", { name: "View", exact: true })).toHaveValue("open");
});

test("activity filters do not change current counts and the dashboard fits a phone", async ({ page }) => {
  await signIn(page, "owner");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const overview = page.getByRole("region", { name: "At a glance" });
  const ledger = page.getByRole("region", { name: "Invoice ledger" });
  const activity = page.getByRole("region", { name: "CRM activity" });
  const currentCounts = await overview.innerText();
  const ledgerCounts = await ledger.innerText();
  await expect(page.getByLabel("From", { exact: true })).toHaveCount(0);
  await activity.getByLabel("Period").selectOption("custom");
  await activity.getByLabel("From").fill("2000-01-02");
  await activity.getByLabel("Through").fill("2000-01-01");
  await activity.getByRole("button", { name: "Apply" }).click();
  await expect(activity.getByRole("alert")).toHaveText("Choose a valid date range of up to one year.");
  await expect(activity.getByText("New customers", { exact: true })).toHaveCount(0);
  await activity.getByLabel("From").fill("2000-01-01");
  await activity.getByRole("button", { name: "Apply" }).click();
  await expect(activity.getByText("No new records in this period.")).toBeVisible();
  await expect(overview).toHaveText(currentCounts.replace(/\s+/g, " "), { useInnerText: true });
  await expect(ledger).toHaveText(ledgerCounts.replace(/\s+/g, " "), { useInnerText: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("sales dashboard shows no invoice data or finance shortcuts", async ({ page }) => {
  await signIn(page, "sales");
  await page.goto("/");
  await expect(page.getByRole("region", { name: "At a glance" }).getByRole("link", { name: /Active leads/ })).toBeVisible();
  await expect(page.getByRole("region", { name: "Invoice ledger" })).toHaveCount(0);
  await expect(page.getByRole("main").getByRole("link", { name: "Finance reports" })).toHaveCount(0);
});

test("customer segments keep export, and contacts have no template or archive shortcuts", async ({ page }) => {
  await signIn(page, "owner");
  await page.goto("/crm/customers");
  const segments = page.getByRole("navigation", { name: "Customer segments" });
  await segments.getByRole("link", { name: "B2B businesses" }).click();
  await expect(page).toHaveURL(/\/crm\/customers\?kind=business$/);
  await expect(segments.getByRole("link", { name: "B2B businesses" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("button", { name: "Remove Kind filter" })).toBeVisible();
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await expect(page.getByRole("radio", { name: /Current results/ })).toBeChecked();
  await page.keyboard.press("Escape");

  await segments.getByRole("link", { name: "Individuals" }).click();
  await expect(page).toHaveURL(/\/crm\/customers\?kind=individual$/);
  await expect(segments.getByRole("link", { name: "Individuals" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("button", { name: "Import", exact: true })).toHaveCount(0);
  await segments.getByRole("link", { name: "All customers" }).click();
  await expect(segments.getByRole("link", { name: "All customers" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("button", { name: "Remove Kind filter" })).toHaveCount(0);

  await page.goto("/crm/contacts");
  await expect(page.getByRole("link", { name: "Empty contact template" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Archive", exact: true })).toHaveCount(0);
  await page.getByText("Export contacts", { exact: true }).click();
  await expect(page.getByRole("link", { name: "Export CSV" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Export XLSX" })).toBeVisible();
});

test("finance does not see the Inbox shortcut or gain access to B2B customers", async ({ page }) => {
  await signIn(page, "finance");
  await expect(page.getByRole("banner").getByRole("link", { name: "Unified Inbox" })).toHaveCount(0);
  await page.goto("/crm/customers?kind=business");
  await expect(page).toHaveURL(/\/denied$/);
});
