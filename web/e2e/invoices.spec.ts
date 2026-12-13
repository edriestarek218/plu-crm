import { openWorkspace, signOut, switchUser } from "./workspace";
import { expect, test } from "@playwright/test";
import ExcelJS from "exceljs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

test("finance can read calculated gross profit and save a manual cost", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill("finance@plu.local");
  await page.getByLabel("Password").fill("finance-plu-dev");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Good day, Finance" })).toBeVisible();
  await openWorkspace(page,"Finance");
  await page.getByRole("navigation",{name:"Finance"}).getByRole("link",{name:"Invoice ledger"}).click();
  await expect(page.getByRole("heading", { name: "Sales invoices" })).toBeVisible();
  await expect(page.getByText("5783.092")).toBeVisible();
  const row = page.locator("tr", { hasText: "#INV-SAMPLE-100" }).filter({ hasText: "Flowers" });
  await row.getByLabel("Other direct expenses for #INV-SAMPLE-100").fill("15");
  await row.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Costs saved")).toBeVisible();
  await page.reload();
  const saved = page.locator("tr", { hasText: "#INV-SAMPLE-100" }).filter({ hasText: "Flowers" });
  await expect(saved.getByLabel("Other direct expenses for #INV-SAMPLE-100")).toHaveValue("15");
  await expect(saved).toContainText("535");
});

test("duplicate filter keeps both rows and events is separate", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill("finance@plu.local");
  await page.getByLabel("Password").fill("finance-plu-dev");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Good day, Finance" })).toBeVisible();
  await page.goto("/finance/invoices");
  await page.getByLabel("Status filter").selectOption("DUPLICATE INVOICE");
  await expect(page).toHaveURL(/status=DUPLICATE(?:\+|%20)INVOICE/);
  await expect(page.locator("tbody tr")).toHaveCount(2);
  await expect(page.locator("tbody").getByText("DUPLICATE INVOICE")).toHaveCount(2);
  await expect(page.locator("tbody").getByText("#INV-SAMPLE-500")).toHaveCount(0);
  await page.goto("/finance/invoices?q=%23INV-SAMPLE-100&department=Events");
  await expect(page.getByText("EV-SAMPLE-01")).toBeVisible();
  await expect(page.locator("tr", { hasText: "FL-SAMPLE-01" })).toHaveCount(0);
});

test("sales cannot see invoice amounts", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill("sales@plu.local");
  await page.getByLabel("Password").fill("sales-plu-dev");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Good day, Sales" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Workspaces" }).getByRole("button", { name: "Finance" })).toHaveCount(0);
  await page.goto("/finance/invoices");
  await expect(page.getByRole("heading", { name: "This workspace is closed" })).toBeVisible();
  await expect(page.getByText("7676.8")).toHaveCount(0);
  const response = await page.request.get("/finance/invoices/export");
  expect(response.status()).toBe(403);
});

test("owner can run the published formula tests", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill("owner@plu.local");
  await page.getByLabel("Password").fill("owner-plu-dev");
  await page.getByRole("button", { name: "Sign in" }).click();
  await switchUser(page,"studio");
  await openWorkspace(page,"Equations");
  await expect(page.getByRole("heading", { name: "Equation studio" })).toBeVisible();
  await page.locator("li", { hasText: "EQ-FIN-GP-001" }).getByRole("link", { name: "Open", exact: true }).click();
  await page.getByRole("button", { name: "Run tests" }).click();
  await expect(page.getByText("Passed").first()).toBeVisible();
});

test("synthetic ledger screenshots", async ({ page }) => {
  const shots = path.resolve("..", "docs", "screenshots");
  await mkdir(shots, { recursive: true });
  await page.setViewportSize({ width: 1680, height: 1000 });

  await page.goto("/login");
  await page.screenshot({ path: path.join(shots, "login.png"), fullPage: true });
  await page.getByLabel("Email").fill("finance@plu.local");
  await page.getByLabel("Password").fill("finance-plu-dev");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Good day, Finance" })).toBeVisible();
  await page.screenshot({ path: path.join(shots, "dashboard-finance.png"), fullPage: true });
  await openWorkspace(page,"Finance");
  await page.getByRole("navigation",{name:"Finance"}).getByRole("link",{name:"Invoice ledger"}).click();
  await expect(page.getByRole("heading", { name: "Sales invoices" })).toBeVisible();
  await page.screenshot({ path: path.join(shots, "finance-invoices.png"), fullPage: true });

  await page.getByLabel("Status filter").selectOption("DUPLICATE INVOICE");
  await expect(page.locator("tbody tr")).toHaveCount(2);
  await page.screenshot({ path: path.join(shots, "finance-invoices-duplicates.png"), fullPage: true });

  await page.getByRole("button", { name: "العربية" }).click();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await page.screenshot({ path: path.join(shots, "finance-invoices-rtl.png"), fullPage: true });
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await page.waitForLoadState("networkidle");

  await signOut(page);
  await page.getByLabel("Email").fill("sales@plu.local");
  await page.getByLabel("Password").fill("sales-plu-dev");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Good day, Sales" })).toBeVisible();
  await page.screenshot({ path: path.join(shots, "dashboard-sales.png"), fullPage: true });
  await page.goto("/finance/invoices");
  await expect(page.getByRole("heading", { name: "This workspace is closed" })).toBeVisible();
  await page.screenshot({ path: path.join(shots, "sales-denied.png"), fullPage: true });

  await signOut(page);
  await page.getByLabel("Email").fill("owner@plu.local");
  await page.getByLabel("Password").fill("owner-plu-dev");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Good day, Owner" })).toBeVisible();
  await page.screenshot({ path: path.join(shots, "dashboard-owner.png"), fullPage: true });
  await switchUser(page,"studio");
  await openWorkspace(page,"Equations");
  await expect(page.getByRole("heading", { name: "Equation studio" })).toBeVisible();
  await page.screenshot({ path: path.join(shots, "studio-equations.png"), fullPage: true });
  await openWorkspace(page,"Columns");
  await expect(page.getByRole("heading", { name: "Column manager" })).toBeVisible();
  await page.screenshot({ path: path.join(shots, "studio-columns.png"), fullPage: true });
  await page.locator("aside").hover();
  await page.getByTitle("Pin navigation",{exact:true}).click();
  await page.getByTitle("Unpin navigation",{exact:true}).click();
  await expect(page.locator("[data-sidebar]")).toHaveAttribute("data-collapsed", "true");
  await page.reload();
  await expect(page.locator("[data-sidebar]")).toHaveAttribute("data-collapsed", "true");
  await page.screenshot({ path: path.join(shots, "sidebar-collapsed.png"), fullPage: true });
  await page.setViewportSize({ width: 834, height: 1112 });
  await page.screenshot({ path: path.join(shots, "tablet-columns.png"), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: path.join(shots, "mobile-columns.png"), fullPage: true });
  await expect(page.getByRole("heading", { name: "Column manager" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Dataset", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "العربية" }).click();
  await page.waitForFunction(() => document.documentElement.dir === "rtl");
  await expect(page.getByLabel("Arabic label").first()).toBeVisible();
  await page.getByRole("button", { name: "English" }).click();
  await page.waitForFunction(() => document.documentElement.dir === "ltr");
});

test("import preview rejects a text amount and does not commit it", async ({ page }) => {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Flowers");
  sheet.addRow([
    "Invoice Number",
    "Lead ID",
    "Order Date",
    "subtotal",
    "total_discount",
    "delivery_cost (customer charge)",
    "amount",
    "total_cost (materials + packaging)",
    "net_profit (Ososs provisional)",
    "Ossos Customer ID",
    "Actual delivery expense",
    "Other direct expenses",
  ]);
  sheet.addRow(["#INV-SAMPLE-900", "FL-NEW", "2026-11-01", 100, 0, 0, "not-a-number", 10, 90, "9", 0, 0]);
  const dir = path.join("e2e", "tmp");
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, "bad-import.xlsx");
  await writeFile(file, Buffer.from(await workbook.xlsx.writeBuffer()));

  await page.goto("/login");
  await page.getByLabel("Email").fill("finance@plu.local");
  await page.getByLabel("Password").fill("finance-plu-dev");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Good day, Finance" })).toBeVisible();
  await page.goto("/finance/invoices");
  await page.getByLabel("Workbook").setInputFiles(file);
  await page.getByRole("button", { name: "Preview import" }).click();
  await expect(page.getByText("must be a number or blank")).toBeVisible();
  await page.screenshot({
    path: path.resolve("..", "docs", "screenshots", "import-rejected.png"),
    fullPage: true,
  });
  await page.getByRole("button", { name: "Commit import" }).click();
  await expect(page.getByText("Nothing was saved")).toBeVisible();
  await page.goto("/finance/invoices?q=%23INV-SAMPLE-900");
  await expect(page.getByText("#INV-SAMPLE-900")).toHaveCount(0);
});

test("owner adds a column, edits it on the invoice page, and a finance user cannot change it", async ({ page }) => {
  const shots = path.resolve("..", "docs", "screenshots");
  await mkdir(shots, { recursive: true });
  await page.setViewportSize({ width: 1680, height: 1000 });
  await page.goto("/login");
  await page.getByLabel("Email").fill("owner@plu.local");
  await page.getByLabel("Password").fill("owner-plu-dev");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Good day, Owner" })).toBeVisible();
  await switchUser(page,"studio");
  await page.goto("/studio/columns");
  const key = `e2e_${Date.now().toString(36)}`;
  const label = `Note ${key}`;
  const renamedLabel = `Renamed ${key}`;
  const columnLink = () => page.locator(`[data-field-key="${key}"]`);
  const add = page.locator("form", { has: page.getByRole("button", { name: "Add column" }) });
  await add.getByLabel("Key").fill(key);
  await add.getByLabel("English label").fill(label);
  await add.evaluate((form) => {
    const input = document.createElement("input");
    input.type = "hidden";
    input.name = "read_finance";
    input.value = "on";
    form.appendChild(input);
  });
  await add.getByRole("button", { name: "Add column" }).click();
  await expect(page.getByRole("heading", { name: label })).toBeVisible();
  await switchUser(page,"owner");
  await page.goto("/finance/invoices");
  await expect(page.getByRole("columnheader", { name: new RegExp(label) })).toBeVisible();
  const row = page.locator("tr", { hasText: "#INV-SAMPLE-100" }).filter({ hasText: "Flowers" });
  await row.getByLabel(`${label} for #INV-SAMPLE-100`).fill("kept-value");
  await row.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Costs saved")).toBeVisible();
  await page.reload();
  const savedInput = page.locator("tr", { hasText: "#INV-SAMPLE-100" }).filter({ hasText: "Flowers" }).getByLabel(`${label} for #INV-SAMPLE-100`);
  await expect(savedInput).toHaveValue("kept-value");
  await savedInput.scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(shots, "phase02b1-operational.png") });

  await switchUser(page,"studio");
  await page.goto("/studio/columns?dataset=sales_invoice");
  await columnLink().click();
  await expect(page.getByRole("heading", { name: label })).toBeVisible();
  await page.getByLabel("English label").first().fill(renamedLabel);
  await page.getByRole("button", { name: "Save column" }).click();
  await expect(page.getByRole("heading", { name: renamedLabel })).toBeVisible();
  await page.getByRole("button", { name: "Move earlier" }).click();
  await expect(page).toHaveURL(/saved=1/);
  await switchUser(page,"owner");
  await page.goto("/finance/invoices");
  const renamed = page.locator("tr", { hasText: "#INV-SAMPLE-100" }).filter({ hasText: "Flowers" });
  await expect(renamed.getByLabel(`${renamedLabel} for #INV-SAMPLE-100`)).toHaveValue("kept-value");

  await switchUser(page,"studio");
  await page.goto("/studio/columns?dataset=sales_invoice");
  await columnLink().click();
  await expect(page.locator("input[name='read_finance']")).toBeChecked();
  await expect(page.locator("input[name='write_finance']")).not.toBeChecked();
  await signOut(page);
  await page.getByLabel("Email").fill("finance@plu.local");
  await page.getByLabel("Password").fill("finance-plu-dev");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Good day, Finance" })).toBeVisible();
  await page.goto("/finance/invoices");
  const financeRow = page.locator("tr", { hasText: "#INV-SAMPLE-100" }).filter({ hasText: "Flowers" });
  await expect(financeRow.getByLabel(`${renamedLabel} for #INV-SAMPLE-100`)).toHaveText("kept-value");
  await expect(financeRow.getByRole("textbox", { name: `${renamedLabel} for #INV-SAMPLE-100` })).toHaveCount(0);
  await expect(page.getByText("5783.092")).toBeVisible();

  await signOut(page);
  await page.getByLabel("Email").fill("owner@plu.local");
  await page.getByLabel("Password").fill("owner-plu-dev");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Good day, Owner" })).toBeVisible();
  await switchUser(page,"studio");
  await page.goto("/studio/columns?dataset=sales_invoice");
  await columnLink().click();
  await expect(page.getByRole("heading", { name: renamedLabel })).toBeVisible();
  await page.getByLabel("Hidden").check();
  await page.getByRole("button", { name: "Save column" }).click();
  await expect(page.getByText("Configuration saved")).toBeVisible();
  await switchUser(page,"owner");
  await page.goto("/finance/invoices");
  await expect(page.getByRole("columnheader", { name: new RegExp(renamedLabel) })).toHaveCount(0);
  await switchUser(page,"studio");
  await page.goto("/studio/columns?dataset=sales_invoice");
  await columnLink().click();
  await expect(page.getByRole("heading", { name: renamedLabel })).toBeVisible();
  await page.getByLabel("Hidden").uncheck();
  await page.getByRole("button", { name: "Save column" }).click();
  await expect(page.getByText("Configuration saved")).toBeVisible();
  await switchUser(page,"owner");
  await page.goto("/finance/invoices");
  await expect(page.locator("tr", { hasText: "#INV-SAMPLE-100" }).filter({ hasText: "Flowers" }).getByLabel(`${renamedLabel} for #INV-SAMPLE-100`)).toHaveValue("kept-value");
  await switchUser(page,"studio");
  await page.goto("/studio/columns?dataset=sales_invoice");
  await columnLink().click();
  await expect(page.getByRole("heading", { name: renamedLabel })).toBeVisible();
  await page.getByLabel("Archived").check();
  await page.getByRole("button", { name: "Save column" }).click();
  await expect(page.getByText("Configuration saved")).toBeVisible();
  await switchUser(page,"owner");
  await page.goto("/finance/invoices");
  await expect(page.getByRole("columnheader", { name: new RegExp(renamedLabel) })).toHaveCount(0);
  await expect(page.getByText("5783.092")).toBeVisible();

  await signOut(page);
  await page.getByLabel("Email").fill("sales@plu.local");
  await page.getByLabel("Password").fill("sales-plu-dev");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Good day, Sales" })).toBeVisible();
  await page.goto("/finance/invoices");
  await expect(page.getByRole("heading", { name: "This workspace is closed" })).toBeVisible();
  await expect(page.getByText("kept-value")).toHaveCount(0);
});

test("owner publishes a calculated column and the invoice page shows it", async ({ page }) => {
  const shots = path.resolve("..", "docs", "screenshots");
  await mkdir(shots, { recursive: true });
  await page.setViewportSize({ width: 1680, height: 1000 });
  const key = `e2e_${Date.now().toString(36)}`;
  const feeKey = `fee_${key}`;
  const echoKey = `echo_${key}`;
  const feeLabel = `Fee ${key}`;
  const echoLabel = `Echo ${key}`;
  await page.goto("/login");
  await page.getByLabel("Email").fill("owner@plu.local");
  await page.getByLabel("Password").fill("owner-plu-dev");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Good day, Owner" })).toBeVisible();

  await switchUser(page,"studio");
  await page.goto("/studio/columns?dataset=sales_invoice");
  const add = page.locator("form", { has: page.getByRole("button", { name: "Add column" }) });
  await add.getByLabel("Key").fill(feeKey);
  await add.getByLabel("English label").fill(feeLabel);
  await add.getByLabel("Type").selectOption("percentage");
  await add.evaluate((form) => {
    const input = document.createElement("input");
    input.type = "hidden";
    input.name = "read_finance";
    input.value = "on";
    form.appendChild(input);
  });
  await add.getByRole("button", { name: "Add column" }).click();
  await expect(page.getByRole("heading", { name: feeLabel })).toBeVisible();

  await switchUser(page,"studio");
  await page.goto("/studio/equations");
  await expect(page.getByRole("heading", { name: "Equation studio" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Discovered workbook skeletons" })).toBeVisible();
  const draft = page.locator("form", { has: page.getByRole("button", { name: "Save draft" }) });
  await draft.getByLabel("Equation identifier").fill(`EQ-${key}`);
  await draft.getByLabel("English name").fill(`Echo ${key}`);
  await draft.getByLabel("New column key").fill(echoKey);
  await draft.getByLabel("New column label").fill(echoLabel);
  await draft.getByLabel("Result type").selectOption("percentage");
  await draft.getByLabel("Expression").fill(`if ${feeKey} is blank then blank else ${feeKey}`);
  await draft.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByRole("heading", { name: `Echo ${key}` })).toBeVisible();
  await page.getByLabel("Description").fill("Twelve and a half");
  await page.getByLabel("Expected result").fill("12.5");
  await page.getByLabel("Inputs, one field per line").fill(`${feeKey}=12.5`);
  await page.getByRole("button", { name: "Add test case" }).click();
  await expect(page.getByText("Test case saved")).toBeVisible();
  await page.getByRole("button", { name: "Run tests" }).click();
  await expect(page.getByText("Passed").first()).toBeVisible();
  await page.screenshot({ path: path.join(shots, "phase02c-studio.png"), fullPage: true });
  await page.getByRole("button", { name: /Approve draft/ }).click();
  await expect(page.getByText("Publication is now available")).toBeVisible();
  await page.getByRole("button", { name: /Publish version/ }).click();
  await expect(page.getByText("Open records outside a locked date range were recalculated")).toBeVisible();

  await switchUser(page,"owner");
  await page.goto("/finance/invoices");
  const row = page.locator("tr", { hasText: "#INV-SAMPLE-100" }).filter({ hasText: "Flowers" });
  const fee = row.getByLabel(`${feeLabel} for #INV-SAMPLE-100`);
  await fee.scrollIntoViewIfNeeded();
  await fee.fill("12.5");
  await row.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Costs saved")).toBeVisible();
  await page.reload();
  await expect(row.getByLabel(`${feeLabel} for #INV-SAMPLE-100`)).toHaveValue("12.5");
  const echo = row.getByLabel(`${echoLabel} for #INV-SAMPLE-100`);
  await expect(echo).toHaveText("12.5%");
  await expect(echo).toHaveCount(1);
  await expect(page.getByText("5783.092")).toBeVisible();
  await echo.scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(shots, "phase02c-operational.png") });

  await signOut(page);
  await page.getByLabel("Email").fill("finance@plu.local");
  await page.getByLabel("Password").fill("finance-plu-dev");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Good day, Finance" })).toBeVisible();
  
  await page.goto("/studio/equations");
  await expect(page.getByRole("heading", { name: "This workspace is closed" })).toBeVisible();
  await page.goto("/finance/invoices");
  const financeRow = page.locator("tr", { hasText: "#INV-SAMPLE-100" }).filter({ hasText: "Flowers" });
  await expect(financeRow.getByLabel(`${feeLabel} for #INV-SAMPLE-100`)).toHaveText("12.5%");
  await expect(financeRow.getByLabel(`${echoLabel} for #INV-SAMPLE-100`)).toHaveText("12.5%");
  await expect(page.getByText("5783.092")).toBeVisible();
});
