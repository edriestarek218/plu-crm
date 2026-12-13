import fs from "node:fs";
import path from "node:path";
import { expect, test, type Browser, type Page } from "@playwright/test";

const shots = path.resolve(__dirname, "../../docs/finalization/screenshots/roles");
const matrixFile = path.resolve(__dirname, "../../docs/finalization/role-matrix.json");
fs.mkdirSync(shots, { recursive: true });

type Account = { key: string; email: string; password: string; label: string; landing: string; allowed: string[]; denied: string[] };

const PROBES = [
  "/owner", "/owner/payroll", "/owner/month-end",
  "/finance", "/finance/invoices", "/finance/exceptions",
  "/sales", "/sales/targets",
  "/crm/my-work", "/crm/customers", "/crm/leads", "/crm/inbox", "/crm/tickets",
  "/performance", "/performance/kpis", "/me/performance", "/me/commission",
  "/operations", "/operations/incidents", "/operations/date-changes",
  "/admin/access", "/studio/equations", "/exchange/import", "/marketing", "/partners",
];

const ACCOUNTS: Account[] = [
  { key: "owner", email: "owner@plu.local", password: "owner-plu-dev", label: "Owner", landing: "/owner",
    allowed: ["/owner/payroll", "/owner/month-end", "/finance/invoices", "/performance/kpis", "/operations/incidents", "/admin/access", "/marketing", "/partners"], denied: ["/studio/equations"] },
  { key: "finance", email: "finance@plu.local", password: "finance-plu-dev", label: "Finance", landing: "/finance",
    allowed: ["/finance/invoices", "/finance/exceptions", "/marketing", "/partners"], denied: ["/owner/payroll", "/owner/month-end", "/studio/equations", "/admin/access", "/operations/incidents"] },
  { key: "salesmanager", email: "salesmanager@plu.local", password: "salesmanager-plu-dev", label: "Sales Manager", landing: "/sales",
    allowed: ["/sales/targets", "/performance", "/performance/kpis", "/crm/leads", "/marketing", "/partners"], denied: ["/owner/payroll", "/finance/invoices", "/admin/access", "/studio/equations"] },
  { key: "sales", email: "sales@plu.local", password: "sales-plu-dev", label: "Sales Member", landing: "/crm/my-work",
    allowed: ["/crm/leads", "/me/performance"], denied: ["/owner", "/owner/payroll", "/finance/invoices", "/admin/access", "/operations/incidents", "/studio/equations", "/marketing", "/partners"] },
  { key: "opsmanager", email: "opsmanager@plu.local", password: "opsmanager-plu-dev", label: "Operations Manager", landing: "/operations",
    allowed: ["/operations/incidents", "/operations/date-changes", "/performance", "/partners"], denied: ["/owner/payroll", "/finance/invoices", "/admin/access", "/studio/equations", "/marketing"] },
  { key: "opsmember", email: "opsmember@plu.local", password: "opsmember-plu-dev", label: "Operations Member", landing: "/operations",
    allowed: ["/operations/incidents", "/operations/date-changes", "/me/performance", "/partners"], denied: ["/owner/payroll", "/finance/invoices", "/admin/access", "/performance/kpis", "/studio/equations", "/marketing"] },
  { key: "manager", email: "manager@plu.local", password: "manager-plu-dev", label: "Department Manager", landing: "/sales",
    allowed: ["/performance"], denied: ["/owner/payroll", "/finance/invoices", "/studio/equations", "/marketing", "/partners"] },
  { key: "support", email: "support@plu.local", password: "support-plu-dev", label: "Customer Support", landing: "/crm/inbox",
    allowed: ["/crm/tickets"], denied: ["/owner/payroll", "/finance/invoices", "/admin/access", "/studio/equations", "/marketing", "/partners"] },
  { key: "marketing", email: "marketing@plu.local", password: "marketing-plu-dev", label: "Marketing", landing: "/marketing",
    allowed: ["/marketing", "/crm/leads"], denied: ["/owner/payroll", "/finance/invoices", "/admin/access", "/studio/equations", "/partners"] },
  { key: "employee", email: "employee@plu.local", password: "employee-plu-dev", label: "Employee", landing: "/me",
    allowed: ["/me/performance"], denied: ["/owner/payroll", "/finance/invoices", "/admin/access", "/operations/incidents", "/studio/equations", "/marketing", "/partners"] },
  { key: "tech", email: "tech@plu.local", password: "tech-plu-dev", label: "ScorTech Technical", landing: "/studio/equations",
    allowed: ["/studio/equations"], denied: ["/owner/payroll", "/owner/month-end", "/admin/access", "/marketing", "/partners"] },
];

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
}

async function probe(page: Page, url: string) {
  const response = await page.goto(url);
  await page.waitForLoadState("networkidle").catch(() => undefined);
  await page.locator("h1").first().waitFor({ timeout: 5000 }).catch(() => undefined);
  const finalPath = new URL(page.url()).pathname;
  const closed = await page.getByRole("heading", { name: "This workspace is closed" }).count();
  const heading = (await page.locator("main h1").first().textContent({ timeout: 2000 }).catch(() => ""))?.trim() ?? "";
  const status = response?.status() ?? 0;
  const outcome = closed || finalPath.startsWith("/denied") ? "denied" : finalPath.startsWith("/login") ? "signed-out" : status === 404 ? "not-found" : status >= 500 ? "error" : "allowed";
  return { url, outcome, finalPath, heading, status };
}

async function navigationOf(page: Page) {
  return page.evaluate(() => {
    const links = [...document.querySelectorAll<HTMLAnchorElement>("nav a[href^='/']")];
    const seen = new Set<string>();
    return links.map((link) => ({ href: link.getAttribute("href") ?? "", text: (link.textContent ?? "").trim().replace(/\s+/g, " ") }))
      .filter((link) => link.text && !seen.has(link.href) && seen.add(link.href));
  });
}

async function freshPage(browser: Browser) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  return { context, page: await context.newPage() };
}

test.describe.configure({ mode: "serial" });

const matrix: Record<string, unknown> = {};

for (const account of ACCOUNTS) {
  test(`${account.label} workspace: landing, navigation and data scope`, async ({ browser }) => {
    const { context, page } = await freshPage(browser);
    await signIn(page, account.email, account.password);
    expect(new URL(page.url()).pathname).toBe(account.landing);
    await expect(page.locator("main")).toBeVisible();
    await page.screenshot({ path: path.join(shots, `${account.key}-landing.png`), fullPage: true });
    const nav = await navigationOf(page);
    const results = [];
    for (const url of PROBES) results.push(await probe(page, url));
    for (const url of account.allowed) expect(results.find((row) => row.url === url)?.outcome, `${account.label} should open ${url}`).toBe("allowed");
    for (const url of account.denied) expect(results.find((row) => row.url === url)?.outcome, `${account.label} must not open ${url}`).toBe("denied");
    expect(results.filter((row) => row.outcome === "error"), "no page may fail for this role").toEqual([]);
    matrix[account.key] = { label: account.label, email: account.email, landing: account.landing, navigation: nav, probes: results };
    await context.close();
  });
}

test("role matrix is written", async () => {
  fs.writeFileSync(matrixFile, JSON.stringify({ generatedAt: new Date().toISOString(), database: "plu_e2e (synthetic seed)", roles: matrix }, null, 2));
  expect(Object.keys(matrix)).toHaveLength(ACCOUNTS.length);
});

test("key workspace screens per role", async ({ browser }) => {
  const screens: Array<[string, string, string, string]> = [
    ["owner", "owner-plu-dev", "/performance/kpis", "owner-kpi-policies"],
    ["owner", "owner-plu-dev", "/admin/access", "owner-access"],
    ["finance", "finance-plu-dev", "/finance/invoices", "finance-invoices"],
    ["salesmanager", "salesmanager-plu-dev", "/performance", "salesmanager-scorecards"],
    ["salesmanager", "salesmanager-plu-dev", "/sales/targets", "salesmanager-targets"],
    ["opsmanager", "opsmanager-plu-dev", "/operations/incidents", "opsmanager-incidents"],
    ["opsmember", "opsmember-plu-dev", "/operations/date-changes", "opsmember-date-changes"],
    ["sales", "sales-plu-dev", "/me/performance", "sales-my-performance"],
  ];
  for (const [user, password, url, name] of screens) {
    const { context, page } = await freshPage(browser);
    await signIn(page, `${user}@plu.local`, password);
    await page.goto(url);
    await expect(page.locator("main h1").first()).toBeVisible();
    await page.screenshot({ path: path.join(shots, `${name}.png`), fullPage: true });
    await context.close();
  }
});

test("owner creates an account, places it, delegates a role and the person signs in with only that access", async ({ browser }) => {
  const stamp = Date.now().toString(36);
  const email = `planner-${stamp}@plu.local`;
  const name = `Demo Planner ${stamp}`;
  const { context, page } = await freshPage(browser);
  await signIn(page, "owner@plu.local", "owner-plu-dev");
  await page.goto("/admin/access");

  await page.getByText("Teams and new roles").click();
  await page.getByRole("textbox", { name: "Team" }).fill(`Weddings ${stamp}`);
  await page.getByRole("button", { name: "Add team" }).click();
  await expect(page.getByRole("status")).toContainText("Saved");

  await page.getByRole("button", { name: "Add an account" }).click();
  const drawer = page.getByRole("dialog", { name: "Add an account" });
  await drawer.getByLabel("Name").fill(name);
  await drawer.getByLabel("Email").fill(email);
  await drawer.getByLabel("Temporary password, optional").fill("Temp-pass-2026!");
  await drawer.getByLabel("Role").selectOption("sales");
  await drawer.getByRole("button", { name: "Create account" }).click();
  await expect(drawer.getByText("Temporary password:")).toBeVisible();
  await page.screenshot({ path: path.join(shots, "owner-demo-1-account-created.png") });

  await page.goto("/admin/access");
  const row = page.locator("table.directory-table").first().getByRole("row").filter({ hasText: email });
  await row.locator("details.row-manage").evaluate((el) => { (el as HTMLDetailsElement).open = true; });
  await row.getByLabel("Department").selectOption({ label: "Flowers" });
  await row.getByLabel("Team").selectOption({ label: `Weddings ${stamp}` });
  await row.getByLabel("Manager").selectOption({ label: "Sales Manager" });
  await row.getByRole("button", { name: "Save placement" }).click();
  await expect(page.getByRole("status")).toContainText("Saved");

  const placed = page.locator("table.directory-table").first().getByRole("row").filter({ hasText: email });
  await expect(placed).toContainText("Flowers");
  await expect(placed).toContainText("Reports to Sales Manager");
  await placed.locator("details.row-manage").evaluate((el) => { (el as HTMLDetailsElement).open = true; });
  await placed.getByLabel(`Add a role for ${name}`).selectOption("operations_member");
  await placed.getByRole("button", { name: "Add role" }).click();
  await expect(page.getByRole("status")).toContainText("Saved");

  await page.goto("/admin/access");
  await page.waitForLoadState("networkidle");
  const delegated = page.locator("table.directory-table").first().getByRole("row").filter({ hasText: email });
  await expect(delegated).toContainText("Operations Member");
  await delegated.locator("details.row-manage").evaluate((el) => {
    (el as HTMLDetailsElement).open = true;
    el.querySelectorAll("details").forEach((inner) => { inner.open = true; });
  });
  await expect(delegated.getByText("read · operations workspace")).toBeVisible();
  await expect(delegated.getByText("read · payroll", { exact: true })).toHaveCount(0);
  await delegated.scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(shots, "owner-demo-2-effective-permissions.png"), fullPage: true });
  await context.close();

  const person = await freshPage(browser);
  await signIn(person.page, email, "Temp-pass-2026!");
  await expect(person.page.getByRole("heading", { name: "Replace your password" })).toBeVisible();
  await person.page.getByLabel("New password").fill("Planner-own-pass-2026");
  await person.page.getByLabel("Confirm").fill("Planner-own-pass-2026");
  await person.page.getByRole("button", { name: "Save password" }).click();
  await person.page.waitForURL((url) => !url.pathname.startsWith("/account"));
  await person.page.goto("/operations");
  await expect(person.page.getByRole("heading", { name: "This workspace is closed" })).toHaveCount(0);
  await person.page.goto("/finance/invoices");
  await expect(person.page.getByRole("heading", { name: "This workspace is closed" })).toBeVisible();
  await person.page.goto("/owner/payroll");
  await expect(person.page.getByRole("heading", { name: "This workspace is closed" })).toBeVisible();
  await person.page.goto("/crm/my-work");
  await person.page.screenshot({ path: path.join(shots, "owner-demo-3-new-person-signed-in.png"), fullPage: true });
  await person.context.close();

  const owner = await freshPage(browser);
  await signIn(owner.page, "owner@plu.local", "owner-plu-dev");
  await owner.page.goto("/admin/access");
  const suspendRow = owner.page.locator("table.directory-table").first().getByRole("row").filter({ hasText: email });
  await suspendRow.getByRole("button", { name: "Suspend" }).click();
  await expect(owner.page.locator("table.directory-table").first().getByRole("row").filter({ hasText: email })).toContainText("Suspended");
  await owner.context.close();
  const blocked = await freshPage(browser);
  await blocked.page.goto("/login");
  await blocked.page.getByLabel("Email").fill(email);
  await blocked.page.getByLabel("Password").fill("Planner-own-pass-2026");
  await blocked.page.getByRole("button", { name: "Sign in" }).click();
  await expect(blocked.page).toHaveURL(/\/login/);
  await blocked.context.close();
});

test("KPI drafts load as draft and no scorecard is official", async ({ browser }) => {
  const { context, page } = await freshPage(browser);
  await signIn(page, "owner@plu.local", "owner-plu-dev");
  await page.goto("/performance/kpis");
  const load = page.getByRole("button", { name: /Load draft sets/ });
  if (await load.count()) await load.click();
  await expect(page.getByRole("link", { name: /Sales Executive/ }).first()).toBeVisible();
  await expect(page.locator(".pill[data-status=active]")).toHaveCount(0);
  await page.screenshot({ path: path.join(shots, "owner-kpi-drafts.png"), fullPage: true });
  await page.getByRole("link", { name: /Sales Executive/ }).first().click();
  await expect(page.getByText(/draft/i).first()).toBeVisible();
  await page.screenshot({ path: path.join(shots, "owner-kpi-set-detail.png"), fullPage: true });
  await page.goto("/performance");
  await expect(page.locator(".data-table")).toBeVisible();
  await expect(page.locator(".data-table td").filter({ hasText: /^Official$/ })).toHaveCount(0);
  await context.close();
});

test("advanced table: sort, filter, hide, pin, save a view and open the drawer", async ({ browser }) => {
  const { context, page } = await freshPage(browser);
  await signIn(page, "owner@plu.local", "owner-plu-dev");
  await page.goto("/performance");
  const table = page.locator(".data-table");
  await expect(table).toBeVisible();
  await table.getByRole("button", { name: /^Employee/ }).click();
  await expect(table.locator("th").first()).toHaveAttribute("aria-sort", "ascending");
  await table.getByRole("textbox", { name: "Filter Employee" }).fill("Sales");
  await expect(table.locator(".dt-count")).toContainText(/of|records/);
  await table.locator("summary", { hasText: "Columns" }).click();
  await table.getByRole("group", { name: "Column visibility" }).getByLabel("Weight measured").uncheck();
  await expect(table.locator("th", { hasText: "Weight measured" })).toHaveCount(0);
  await table.locator("summary", { hasText: "Columns" }).click();
  await table.getByLabel("Department column options").click();
  await table.getByRole("button", { name: "Pin left" }).click();
  page.once("dialog", (dialog) => dialog.accept("Sales people"));
  await table.getByRole("button", { name: "Save view" }).click();
  await expect(table.getByRole("status")).toContainText("Saved view");
  await page.reload();
  await page.locator(".data-table select[aria-label='Saved view']").selectOption({ label: "Sales people" });
  await expect(page.locator(".data-table th", { hasText: "Weight measured" })).toHaveCount(0);
  await page.locator(".data-table tbody tr").first().click();
  await expect(page.getByRole("dialog", { name: "Scorecard summary" })).toBeVisible();
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
  await page.screenshot({ path: path.join(shots, "table-saved-view-drawer.png"), fullPage: true });
  await context.close();
});

test("marketing spend needs finance verification, and a partner case collects role-owned confirmations", async ({ browser }) => {
  const stamp = Date.now().toString(36).toUpperCase();
  const code = `E2E-${stamp}`;
  const marketing = await freshPage(browser);
  await signIn(marketing.page, "marketing@plu.local", "marketing-plu-dev");
  await marketing.page.goto("/marketing");
  const openPanel = (page: Page, title: string) => page.locator("details", { has: page.locator("summary", { hasText: title }) }).evaluate((node) => { (node as HTMLDetailsElement).open = true; });
  await openPanel(marketing.page, "Add or update a campaign");
  await marketing.page.locator("input[name=code]").fill(code);
  await marketing.page.locator("input[name=name]").fill("Browser campaign");
  await marketing.page.locator("input[name=budget]").fill("5000");
  await marketing.page.getByRole("button", { name: "Save campaign" }).click();
  await expect(marketing.page.getByText("Saved.")).toBeVisible();
  await openPanel(marketing.page, "Record actual spend");
  await marketing.page.locator("select[name=campaignId]").first().selectOption({ label: `${code} · Browser campaign` });
  await marketing.page.locator("input[name=month]").fill("2026-12");
  const spendForm = marketing.page.locator("form").filter({ has: marketing.page.locator("input[name=amount]") });
  await spendForm.locator("input[name=amount]").fill("1200");
  await spendForm.locator("input[name=evidence]").fill("Meta export");
  await marketing.page.getByRole("button", { name: "Save spend" }).click();
  await expect(marketing.page.getByText("Saved.")).toBeVisible();
  const spendRow = marketing.page.locator("table.directory-table tr", { hasText: code });
  await expect(spendRow).toContainText("Awaiting finance");
  await expect(marketing.page.locator(".data-table tr", { hasText: code })).not.toContainText("1,200.00");
  await marketing.context.close();

  const finance = await freshPage(browser);
  await signIn(finance.page, "finance@plu.local", "finance-plu-dev");
  await finance.page.goto("/marketing");
  await finance.page.locator("table.directory-table tr", { hasText: code }).getByRole("button", { name: "Verify" }).click();
  await expect(finance.page.getByText("Saved.")).toBeVisible();
  await expect(finance.page.locator("table.directory-table tr", { hasText: code })).toContainText("Yes");
  await expect(finance.page.locator(".data-table tr", { hasText: code })).toContainText("1,200.00");
  await expect(finance.page.getByText("Add or update a campaign")).toHaveCount(0);
  await finance.page.screenshot({ path: path.join(shots, "finance-marketing-verified.png"), fullPage: true });
  await finance.context.close();

  const leader = await freshPage(browser);
  await signIn(leader.page, "salesmanager@plu.local", "salesmanager-plu-dev");
  await leader.page.goto("/partners");
  await openPanel(leader.page, "Open a partner case");
  await leader.page.locator("input[name=month]").fill("2026-12");
  await leader.page.getByLabel("Partner", { exact: true }).fill(`Cafe ${stamp}`);
  await leader.page.getByLabel("Invoice / order no.").fill(`INV-${stamp}`);
  await leader.page.getByRole("button", { name: "Open case" }).click();
  await expect(leader.page.getByText("Saved.")).toBeVisible();
  const caseRow = leader.page.locator("tr", { hasText: `Cafe ${stamp}` });
  await caseRow.getByRole("button", { name: "Confirm" }).first().click();
  await expect(leader.page.locator("tr", { hasText: `Cafe ${stamp}` })).toContainText("1/4");
  await expect(leader.page.locator("tr", { hasText: `Cafe ${stamp}` }).getByRole("button", { name: "Confirm" })).toHaveCount(0);
  await leader.context.close();

  const ops = await freshPage(browser);
  await signIn(ops.page, "opsmember@plu.local", "opsmember-plu-dev");
  await ops.page.goto("/partners");
  await expect(ops.page.getByText("Open a partner case")).toHaveCount(0);
  const opsRow = ops.page.locator("tr", { hasText: `Cafe ${stamp}` });
  await expect(opsRow.getByRole("button", { name: "Confirm" })).toHaveCount(1);
  await opsRow.getByRole("button", { name: "Confirm" }).click();
  await expect(ops.page.locator("tr", { hasText: `Cafe ${stamp}` })).toContainText("2/4");
  await ops.page.screenshot({ path: path.join(shots, "opsmember-partner-cases.png"), fullPage: true });
  await ops.context.close();
});
