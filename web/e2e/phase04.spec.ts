import { openWorkspace, signOut, switchUser } from "./workspace";
import { expect, test } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";

const shots = path.resolve("..", "docs", "screenshots");

async function signIn(page: import("@playwright/test").Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Good day/ })).toBeVisible();
}

test("owner runs a lead from a customer through the pipeline, tasks, and follow-ups", async ({ page }) => {
  await mkdir(shots, { recursive: true });
  const stamp = Date.now().toString().slice(-6);
  const customerName = `Phase Guest ${stamp}`;
  const leadTitle = `Rose order ${stamp}`;
  const fieldKey = `guestnote${stamp}`;
  const fieldLabel = `Guest note ${stamp}`;
  await signIn(page, "owner@plu.local", "owner-plu-dev");

  await switchUser(page,"studio");
  await openWorkspace(page,"Columns");
  await page.locator("select[name=dataset]").selectOption("customer");
  await page.getByRole("button", { name: "Open dataset" }).click();
  const addColumn = page.getByRole("heading", { name: "Add a column" }).locator("xpath=ancestor::section[1]");
  await addColumn.getByRole("textbox", { name: "Key", exact: true }).fill(fieldKey);
  await addColumn.getByRole("textbox", { name: "English label" }).fill(fieldLabel);
  await addColumn.getByRole("button", { name: "Add column" }).click();
  await expect(page.getByText(fieldKey)).toBeVisible();

  await switchUser(page,"owner");
  await openWorkspace(page,"Customers");
  await page.getByRole("button", { name: "Create customer" }).click();
  await page.getByLabel("Display name").fill(customerName);
  await page.getByRole("textbox", { name: "Phone", exact: true }).fill("+966 55 440 2200");
  await page.getByRole("dialog", { name: "Create customer" }).getByRole("button", { name: "Create customer" }).click();
  await expect(page.getByRole("heading", { name: customerName })).toBeVisible();
  await page.getByLabel(fieldLabel).fill("Evening");
  await page.locator("form").filter({ has: page.getByLabel(fieldLabel) }).getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved.")).toBeVisible();

  await page.getByRole("navigation", { name: "Customer sections" }).getByRole("link", { name: "Contacts" }).click();
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Evening desk");
  await page.getByRole("button", { name: "Add contact" }).click();
  await expect(page.getByRole("heading", { name: "Evening desk" })).toBeVisible();

  await page.getByRole("navigation", { name: "Customer sections" }).getByRole("link", { name: "Leads" }).click();
  await page.getByRole("link", { name: "Create a lead" }).click();
  await page.getByLabel("Title").fill(leadTitle);
  await page.getByLabel("Estimated value").fill("1500");
  await page.getByRole("button", { name: "Create lead" }).click();
  await expect(page.getByRole("heading", { name: leadTitle })).toBeVisible();
  await expect(page.getByText(/LD-/)).toBeVisible();
  const leadUrl = page.url();
  await page.screenshot({ path: path.join(shots, "phase04-lead-desktop.png"), fullPage: true });

  await openWorkspace(page,"Pipeline");
  await expect(page.getByRole("heading", { name: /pipeline/i })).toBeVisible();
  await expect(page.getByText(leadTitle)).toBeVisible();
  await page.getByRole("article").filter({ hasText: leadTitle }).getByRole("combobox").selectOption({ label: "In progress" });
  await expect(page.getByText("Stage saved.")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "In progress" }).locator("xpath=ancestor::section[1]")).toContainText(leadTitle);
  await page.screenshot({ path: path.join(shots, "phase04-pipeline-desktop.png"), fullPage: true });
  await page.setViewportSize({ width: 820, height: 1100 });
  await page.screenshot({ path: path.join(shots, "phase04-pipeline-tablet.png"), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: path.join(shots, "phase04-pipeline-mobile.png"), fullPage: true });
  await page.setViewportSize({ width: 1280, height: 800 });

  await page.goto(leadUrl);
  await page.getByRole("navigation", { name: "Lead sections" }).getByRole("link", { name: "Tasks" }).click();
  const taskForm = page.getByRole("button", { name: "Create task" }).locator("xpath=ancestor::form[1]");
  await taskForm.getByLabel("Title").fill("Send the proposal");
  await taskForm.getByRole("button", { name: "Create task" }).click();
  await expect(page.getByText("Send the proposal")).toBeVisible();

  await page.getByRole("navigation", { name: "Lead sections" }).getByRole("link", { name: "Follow-ups" }).click();
  const followForm = page.getByRole("button", { name: "Record follow-up" }).locator("xpath=ancestor::form[1]");
  await followForm.getByLabel("Date", { exact: true }).fill("2026-12-02");
  await followForm.getByLabel("Method").fill("Phone");
  await followForm.getByLabel("Notes").fill("First call");
  await followForm.getByRole("button", { name: "Record follow-up" }).click();
  await expect(page.getByText("First call")).toBeVisible();
  await followForm.getByLabel("Date", { exact: true }).fill("2026-12-09");
  await followForm.getByLabel("Method").fill("Phone");
  await followForm.getByLabel("Notes").fill("Second call");
  await followForm.getByLabel("Next date").fill("2026-12-16");
  await followForm.getByRole("button", { name: "Record follow-up" }).click();
  await expect(page.getByText("First call")).toBeVisible();
  await expect(page.getByText("Second call")).toBeVisible();
  await page.reload();
  await expect(page.getByText("First call")).toBeVisible();
  await expect(page.getByText("Second call")).toBeVisible();
  await page.screenshot({ path: path.join(shots, "phase04-followups-desktop.png"), fullPage: true });

  await page.getByRole("link", { name: customerName }).click();
  await page.getByRole("navigation", { name: "Customer sections" }).getByRole("link", { name: "Leads" }).click();
  await expect(page.getByText(leadTitle)).toBeVisible();
  await page.getByRole("navigation", { name: "Customer sections" }).getByRole("link", { name: "Tasks" }).click();
  await expect(page.getByText("Send the proposal")).toBeVisible();
  await page.getByRole("navigation", { name: "Customer sections" }).getByRole("link", { name: "Follow-ups" }).click();
  await expect(page.getByText("First call")).toBeVisible();
  await expect(page.getByText("Second call")).toBeVisible();
  await page.screenshot({ path: path.join(shots, "phase04-customer-relations.png"), fullPage: true });

  await page.goto("/");
  const overview = page.getByRole("region", { name: "At a glance" });
  await expect(overview.getByRole("link", { name: /Active leads/ })).toBeVisible();
  await expect(overview.getByRole("link", { name: /Open tasks/ })).toBeVisible();
  await page.screenshot({ path: path.join(shots, "phase04-dashboard-desktop.png"), fullPage: true });

  await page.goto("/crm/leads");
  await page.getByRole("button", { name: "العربية" }).click();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByRole("cell", { name: leadTitle })).toBeVisible();
  await page.screenshot({ path: path.join(shots, "phase04-leads-rtl.png"), fullPage: true });

  await page.goto("/crm/customers");
  const csv = page.waitForEvent("download");
  await page.getByRole("link", { name: "Export CSV" }).click();
  expect((await csv).suggestedFilename()).toContain(".csv");
  const xlsx = page.waitForEvent("download");
  await page.getByRole("link", { name: "Export XLSX" }).click();
  expect((await xlsx).suggestedFilename()).toContain(".xlsx");

  const deniedExport = await page.request.get("/crm/leads/export");
  expect(deniedExport.status()).toBe(200);

  await signOut(page);
  await signIn(page, "sales@plu.local", "sales-plu-dev");
  await page.goto(leadUrl);
  await expect(page.getByRole("heading", { name: "This workspace is closed" })).toBeVisible();
  await page.goto("/finance/invoices");
  await expect(page.getByRole("heading", { name: "This workspace is closed" })).toBeVisible();
  const salesExport = await page.request.get("/crm/customers/export");
  expect(salesExport.status()).toBe(403);

  await signOut(page);
  await signIn(page, "finance@plu.local", "finance-plu-dev");
  await page.goto("/crm/leads");
  await expect(page.getByRole("heading", { name: "This workspace is closed" })).toBeVisible();
  await page.goto(leadUrl);
  await expect(page.getByRole("heading", { name: "This workspace is closed" })).toBeVisible();
});
