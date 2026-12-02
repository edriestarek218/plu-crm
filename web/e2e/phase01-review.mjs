import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";

const out = path.resolve("..", "docs", "screenshots", "review");
await mkdir(out, { recursive: true });
const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1680, height: 1050 },
  deviceScaleFactor: 2,
});
const page = await context.newPage();
const base = "http://127.0.0.1:3000";
const log = [];

async function shot(name) {
  await page.screenshot({ path: path.join(out, name) });
  log.push(`shot ${name} ${page.url()}`);
}

async function signIn(email, password) {
  await page.goto(`${base}/login`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(`${base}/`);
}

await page.goto(`${base}/login`);
await page.getByText("Powered by Scortech").waitFor();
await shot("01-login-desktop-ltr.png");
await page.getByRole("button", { name: "العربية" }).click();
await page.waitForFunction(() => document.documentElement.dir === "rtl");
await shot("02-login-desktop-rtl.png");
await page.getByRole("button", { name: "English" }).click();
await page.waitForFunction(() => document.documentElement.dir === "ltr");

await signIn("owner@plu.local", "owner-plu-dev");
await page.getByRole("heading", { name: "Good day, Owner" }).waitFor();
await shot("03-owner-dashboard-desktop.png");

const ownerLinks = ["Sales invoices", "Columns", "Equations", "Dashboard"];
for (const name of ownerLinks) {
  await page.getByRole("navigation", { name: "Workspaces" }).getByRole("link", { name }).click();
  await page.waitForLoadState("networkidle");
  log.push(`owner nav ${name} -> ${page.url()}`);
}
await shot("04-owner-sidebar-dashboard.png");
await page.getByRole("navigation", { name: "Workspaces" }).getByRole("link", { name: "Sales invoices" }).click();
await page.getByRole("heading", { name: "Sales invoices" }).waitFor();
await shot("05-invoice-import-desktop.png");
const exported = await page.request.get(`${base}/finance/invoices/export`);
log.push(`owner export ${exported.status()} ${exported.headers()["content-type"]}`);
await page.getByRole("link", { name: "Export" }).waitFor();
await page.getByLabel("Status").selectOption("DUPLICATE INVOICE");
await page.getByRole("button", { name: "Apply" }).click();
await page.waitForURL(/status=/);
log.push(`filter ${page.url()}`);
await page.getByRole("navigation", { name: "Workspaces" }).getByRole("link", { name: "Columns" }).click();
await page.getByRole("heading", { name: "Column manager" }).waitFor();
await shot("06-column-manager-desktop.png");
await page.getByRole("navigation", { name: "Workspaces" }).getByRole("link", { name: "Equations" }).click();
await page.getByRole("heading", { name: "Equation studio" }).waitFor();
await shot("07-equation-studio-desktop.png");
await page.getByRole("link", { name: "Open" }).first().click();
await page.getByRole("heading", { level: 1 }).waitFor();
log.push(`equation detail ${page.url()}`);
await page.getByRole("button", { name: "Run tests" }).click();
await page.getByText("Passed").first().waitFor();
log.push("equation tests passed");
await page.getByRole("button", { name: "العربية" }).click();
await page.waitForFunction(() => document.documentElement.dir === "rtl");
await shot("08-equation-studio-rtl.png");
await page.getByRole("button", { name: "English" }).click();
await page.waitForFunction(() => document.documentElement.dir === "ltr");
await page.getByRole("button", { name: "Collapse sidebar" }).click();
await page.locator("[data-sidebar][data-collapsed='true']").waitFor();
await page.reload();
await page.locator("[data-sidebar][data-collapsed='true']").waitFor();
await shot("09-sidebar-collapsed.png");
await page.getByRole("button", { name: "Expand sidebar" }).click();
await page.getByRole("button", { name: "Sign out" }).evaluate((button) => {
  const form = button.closest("form");
  if (!form) throw new Error("Sign out form was not found");
  form.requestSubmit();
});
await page.waitForURL(/\/login/);
log.push("owner signed out");

await signIn("finance@plu.local", "finance-plu-dev");
await page.getByRole("heading", { name: "Good day, Finance" }).waitFor();
await shot("10-finance-dashboard-desktop.png");
const financeNav = await page.getByRole("navigation", { name: "Workspaces" }).innerText();
if (!financeNav.includes("Sales invoices") || financeNav.includes("Equations") || financeNav.includes("Columns")) {
  throw new Error(`Unexpected finance navigation: ${financeNav}`);
}
await page.getByRole("navigation", { name: "Workspaces" }).getByRole("link", { name: "Sales invoices" }).click();
await page.getByRole("heading", { name: "Sales invoices" }).waitFor();
log.push("finance invoices opened");
await page.getByRole("button", { name: "Sign out" }).evaluate((button) => {
  const form = button.closest("form");
  if (!form) throw new Error("Sign out form was not found");
  form.requestSubmit();
});

await signIn("sales@plu.local", "sales-plu-dev");
await page.getByRole("heading", { name: "Good day, Sales" }).waitFor();
await page.getByText("Invoice metrics are unavailable").waitFor();
await shot("11-sales-dashboard-desktop.png");
const salesNav = await page.getByRole("navigation", { name: "Workspaces" }).innerText();
if (salesNav.includes("Sales invoices") || salesNav.includes("Equations")) {
  throw new Error(`Sales saw a forbidden workspace: ${salesNav}`);
}
const denied = await page.request.get(`${base}/finance/invoices`);
log.push(`sales direct invoices status ${denied.status()} url ${denied.url()}`);
await page.goto(`${base}/finance/invoices`);
await page.getByRole("heading", { name: "This workspace is closed" }).waitFor();
log.push("sales direct route denied");
await page.goto(`${base}/`);
await page.getByRole("heading", { name: "Good day, Sales" }).waitFor();
await page.getByRole("button", { name: "العربية" }).click();
await page.waitForFunction(() => document.documentElement.dir === "rtl");
await shot("12-sales-dashboard-rtl.png");
await page.getByRole("button", { name: "English" }).click();
await page.waitForFunction(() => document.documentElement.dir === "ltr");

await page.setViewportSize({ width: 834, height: 1112 });
await shot("13-sales-tablet.png");
await page.setViewportSize({ width: 390, height: 844 });
await page.getByRole("button", { name: "Menu" }).click();
await shot("14-sales-mobile-menu.png");
await page.getByRole("button", { name: "Sign out" }).evaluate((button) => {
  const form = button.closest("form");
  if (!form) throw new Error("Sign out form was not found");
  form.requestSubmit();
});
await page.waitForURL(/\/login/);
await page.setViewportSize({ width: 390, height: 844 });
await shot("15-login-mobile.png");
await page.setViewportSize({ width: 834, height: 1112 });
await shot("16-login-tablet.png");

await browser.close();
console.log(log.join("\n"));
