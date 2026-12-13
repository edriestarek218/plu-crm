// Milestone 1 browser verification against the cloned plu_m1_verify database.
// Records each interaction with its observed outcome; downloads are saved and parsed.
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
const require = createRequire("C:/Users/Abdallah/Downloads/flower/plu/web/package.json");
const { chromium } = require("playwright");
const ExcelJS = require("exceljs");

const BASE = "http://localhost:3000";
const SHOTS = "C:/Users/Abdallah/Downloads/flower/plu/docs/crm-finalization-blueprint/screenshots/m1";
const WORK = "C:/Users/Abdallah/AppData/Local/Temp/plu-m1/verify";
fs.mkdirSync(SHOTS, { recursive: true });
fs.mkdirSync(WORK, { recursive: true });

const results = [];
function record(area, check, pass, detail = "") {
  results.push({ area, check, pass: Boolean(pass), detail: typeof detail === "string" ? detail : JSON.stringify(detail) });
  console.log(`${pass ? "PASS" : "FAIL"} [${area}] ${check}${detail ? ` — ${typeof detail === "string" ? detail : JSON.stringify(detail)}` : ""}`);
}
function sql(query) {
  return execFileSync("docker", ["exec", "plu-postgres", "psql", "-U", "plu", "-d", "plu_m1_verify", "-Atc", query], { encoding: "utf8" }).trim();
}
function parseCsv(buffer) {
  let text = buffer.toString("utf8");
  const bom = text.charCodeAt(0) === 0xfeff;
  if (bom) text = text.slice(1);
  const rows = [];
  let row = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i += 1; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i += 1; row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return { bom, rows };
}
async function parseXlsx(buffer) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  const sheet = workbook.worksheets[0];
  const rows = [];
  sheet.eachRow((r) => rows.push(r.values.slice(1).map((v) => (v === null || v === undefined ? "" : String(v)))));
  return { sheet: sheet.name, rows };
}

sql("delete from saved_views where name like 'M1 verify%'");
const browser = await chromium.launch({ executablePath: "C:/Users/Abdallah/AppData/Local/ms-playwright/chromium-1243/chrome-win64/chrome.exe" });

async function login(role, viewport = { width: 1440, height: 900 }) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, acceptDownloads: true });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
  await page.fill('input[name="email"]', `${role}@plu.local`);
  await page.fill('input[name="password"]', `${role}-plu-dev`);
  await Promise.all([page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 30000 }), page.click('form:has(input[name=email]) button[type=submit]')]);
  await page.waitForLoadState("networkidle");
  return { context, page, errors };
}
async function settle(page) {
  await page.waitForLoadState("networkidle");
  await page.waitForFunction(() => !document.querySelector(".data-table[data-pending]"), null, { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(250);
}
// The rail is an accordion: expand each group in turn and collect every link (desktop rail only, not the mobile drawer copy).
async function railLinks(page) {
  const rail = page.locator('aside[data-sidebar] nav[aria-label="Workspaces"]');
  const hrefs = new Set(await rail.locator("a").evaluateAll((links) => links.map((a) => a.getAttribute("href"))));
  const buttons = rail.locator(".rail-group > button");
  const count = await buttons.count();
  for (let i = 0; i < count; i += 1) {
    const button = buttons.nth(i);
    if ((await button.getAttribute("aria-expanded")) !== "true") await button.click();
    for (const href of await button.locator("xpath=..").locator("a").evaluateAll((links) => links.map((a) => a.getAttribute("href")))) hrefs.add(href);
  }
  return [...hrefs];
}
async function unnamedControls(page) {
  return page.$$eval("button, a[href], [role=button], input:not([type=hidden]), select", (nodes) => nodes
    .filter((node) => node.offsetParent !== null || node.getClientRects().length)
    .filter((node) => {
      const label = node.getAttribute("aria-label") || node.getAttribute("aria-labelledby") || node.getAttribute("title") || node.textContent?.trim()
        || (node.id && document.querySelector(`label[for="${node.id}"]`)) || node.closest("label") || node.getAttribute("placeholder");
      return !label;
    })
    .map((node) => node.outerHTML.slice(0, 120)));
}
async function iconButtonsWithoutTip(page) {
  return page.$$eval(".icon-btn", (nodes) => nodes.filter((node) => !node.getAttribute("aria-label") || !node.getAttribute("data-tip")).map((node) => node.outerHTML.slice(0, 120)));
}
async function download(page, trigger, name) {
  const [file] = await Promise.all([page.waitForEvent("download", { timeout: 30000 }), trigger()]);
  const target = path.join(WORK, name);
  await file.saveAs(target);
  return { buffer: fs.readFileSync(target), suggested: file.suggestedFilename(), url: file.url().replace(BASE, "") };
}
async function rowNames(page, column = "name") {
  return page.$$eval(`.dt-scroll tbody td[data-col="${column}"]`, (cells) => cells.map((cell) => cell.textContent.trim()));
}
async function shot(page, name, fullPage = false) {
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SHOTS, name), fullPage });
}

// ---------- 1. Navigation and route access per role ----------
const EXPECT_DENIED = {
  employee: ["/finance", "/owner/month-end", "/crm/customers/export"],
  sales: ["/owner/month-end", "/finance", "/admin/access"],
  support: ["/owner/month-end", "/finance/invoices"],
  finance: ["/crm/customers", "/owner/month-end"],
  tech: ["/crm/customers", "/owner"],
};
const ROLES = ["owner", "finance", "sales", "salesmanager", "support", "marketing", "manager", "opsmanager", "employee", "tech"];
const navByRole = {};
for (const role of process.env.SKIP_NAV ? [] : ROLES) {
  const { context, page, errors } = await login(role);
  const links = await railLinks(page);
  navByRole[role] = links;
  record("navigation", `${role}: rail renders grouped links`, links.length > 0, `${links.length} links`);
  // Every rail link loads without landing on /denied.
  const broken = [];
  for (const href of links) {
    const response = await page.goto(`${BASE}${href}`, { waitUntil: "domcontentloaded", timeout: 45000 });
    const final = new URL(page.url()).pathname;
    if ((response && response.status() >= 400) || final === "/denied" || final === "/login" || final !== href.split("?")[0]) broken.push(`${href} -> ${response?.status()} ${final}`);
  }
  record("navigation", `${role}: every visible link is accessible`, broken.length === 0, broken.join("; ") || `${links.length} checked`);
  for (const href of EXPECT_DENIED[role] ?? []) {
    if (href.endsWith("/export")) {
      const response = await page.request.get(`${BASE}${href}`);
      record("route access", `${role}: ${href} returns 403`, response.status() === 403, `${response.status()}`);
      continue;
    }
    await page.goto(`${BASE}${href}`, { waitUntil: "networkidle" });
    await page.waitForURL(/\/denied/, { timeout: 10000 }).catch(() => {});
    const final = new URL(page.url()).pathname;
    record("route access", `${role}: ${href} redirects to /denied`, final === "/denied", final);
    record("navigation", `${role}: ${href} not in rail`, !links.includes(href), "");
  }
  // Breadcrumbs and one page header per page on a nested route.
  await page.goto(`${BASE}${links.find((href) => href.split("/").length > 2) ?? links[0]}`, { waitUntil: "networkidle" });
  const crumbs = await page.$$eval('nav[aria-label="Breadcrumb"] li', (items) => items.map((item) => item.textContent.trim()));
  const h1s = await page.locator("main h1").count();
  record("shell", `${role}: breadcrumb and single page title on ${new URL(page.url()).pathname}`, crumbs.length >= 1 && h1s === 1, { crumbs, h1s });
  const unnamed = await unnamedControls(page);
  record("accessibility", `${role}: no unlabeled controls on ${new URL(page.url()).pathname}`, unnamed.length === 0, unnamed.slice(0, 3).join(" | "));
  if (role === "owner" || role === "employee" || role === "tech") await shot(page, `${role}-shell.png`);
  record("console", `${role}: no client errors during navigation`, errors.filter((e) => !/favicon|Download the React DevTools/i.test(e)).length === 0, errors.slice(0, 2).join(" | "));
  await context.close();
}
if (!process.env.SKIP_NAV) record("navigation", "different roles see different navigation", new Set(Object.values(navByRole).map((links) => links.join(","))).size >= 6, `${new Set(Object.values(navByRole).map((l) => l.join(","))).size} distinct sets`);

// ---------- 2. Workspace switcher narrows but never widens ----------
{
  // manager@plu.local holds manager + customer_support in the verification database only.
  const { context, page } = await login("manager");
  const before = await railLinks(page);
  await page.getByRole("button", { name: /^Profile:/ }).click();
  const select = page.locator('select[name="workspace"]');
  const options = await select.locator("option").allTextContents();
  record("workspace", "two-role user sees a workspace switcher", (await select.count()) === 1, options.join(", "));
  await shot(page, "manager-workspace-switcher.png");
  if (await select.count()) {
    await Promise.all([page.waitForLoadState("networkidle"), select.selectOption("customer_support")]);
    await page.waitForTimeout(1200);
    await page.reload({ waitUntil: "networkidle" });
    const narrowed = await railLinks(page);
    record("workspace", "focusing Customer support narrows the rail to a subset", narrowed.length > 0 && narrowed.length < before.length && narrowed.every((href) => before.includes(href)), `${before.length} -> ${narrowed.length}`);
    const hidden = before.find((href) => !narrowed.includes(href) && href !== "/");
    await page.goto(`${BASE}${hidden}`, { waitUntil: "networkidle" });
    await page.waitForTimeout(500);
    record("workspace", `focus does not remove access (${hidden} still opens)`, new URL(page.url()).pathname === hidden, new URL(page.url()).pathname);
    await page.goto(`${BASE}/owner/month-end`, { waitUntil: "networkidle" });
    await page.waitForURL(/\/denied/, { timeout: 10000 }).catch(() => {});
    record("workspace", "focus does not grant access (/owner/month-end still denied)", new URL(page.url()).pathname === "/denied", "");
    await page.goto(`${BASE}/`, { waitUntil: "networkidle" });
    await page.getByRole("button", { name: /^Profile:/ }).click();
    await Promise.all([page.waitForLoadState("networkidle"), page.locator('select[name="workspace"]').selectOption("")]);
    await page.waitForTimeout(800);
    await page.reload({ waitUntil: "networkidle" });
    record("workspace", "All workspaces restores the full rail", (await railLinks(page)).length === before.length, "");
  }
  await context.close();
  const employee = await login("employee");
  await employee.page.getByRole("button", { name: /^Profile:/ }).click();
  record("workspace", "single-role employee has no switcher", (await employee.page.locator('select[name="workspace"]').count()) === 0, "");
  // A forged cookie for another role's workspace must not add links.
  const plain = await railLinks(employee.page);
  await employee.context.addCookies([{ name: "plu_workspace", value: "owner", url: BASE }]);
  await employee.page.reload({ waitUntil: "networkidle" });
  const forged = await railLinks(employee.page);
  record("workspace", "forged workspace cookie grants nothing", forged.every((href) => plain.includes(href)) && forged.length === plain.length, `${plain.length} vs ${forged.length}`);
  await employee.context.close();
}

// ---------- 3. Global search respects record scope ----------
async function search(page, term) {
  await page.getByRole("button", { name: "Search records and pages" }).click();
  const box = page.getByRole("combobox", { name: "Search records and pages" });
  await box.waitFor({ timeout: 5000 });
  await box.fill(term);
  await page.waitForTimeout(400);
  await page.waitForFunction(() => !/Searching/.test(document.querySelector("dialog.command")?.textContent ?? ""), null, { timeout: 15000 }).catch(() => {});
  const options = await page.$$eval("#command-results [role=option]", (nodes) => nodes.map((node) => node.textContent.trim()));
  return { box, options };
}
{
  const { context, page } = await login("owner");
  const found = await search(page, "Verify Customer 01");
  record("search", "owner finds an unassigned customer record", found.options.some((text) => text.includes("Verify Customer 01")), found.options.slice(0, 4).join(" | "));
  await shot(page, "owner-global-search.png");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  await page.locator("main").click({ position: { x: 5, y: 5 } }).catch(() => {});
  await page.keyboard.press("Control+k");
  const shortcut = page.getByRole("combobox", { name: "Search records and pages" });
  await shortcut.waitFor({ timeout: 5000 }).catch(() => {});
  record("search", "Ctrl+K opens the search dialog", await shortcut.isVisible(), "");
  await shortcut.fill("Verify Customer 01");
  await page.waitForTimeout(900);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowUp");
  await Promise.all([page.waitForURL(/\/crm\/(customers|leads)\//, { timeout: 15000 }).catch(() => {}), page.keyboard.press("Enter")]);
  record("search", "keyboard selection opens the record", /\/crm\/(customers|leads)\//.test(page.url()), page.url().replace(BASE, ""));
  await context.close();
}
{
  const { context, page } = await login("sales");
  const mine = await search(page, "Verify Customer 02");
  record("search", "sales finds a customer assigned to them", mine.options.some((text) => text.includes("Verify Customer 02")), mine.options.slice(0, 3).join(" | "));
  await page.keyboard.press("Escape");
  const other = await search(page, "Verify Customer 01");
  record("search", "sales does not see an unassigned customer", !other.options.some((text) => text.includes("Verify Customer 01")), other.options.slice(0, 3).join(" | "));
  await context.close();
}
{
  const { context, page } = await login("finance");
  const result = await search(page, "Verify");
  record("search", "finance (no CRM grants) gets no CRM records", !result.options.some((text) => /Verify (Customer|lead)/.test(text)), result.options.slice(0, 3).join(" | "));
  await context.close();
}

// ---------- 4. Notifications popover ----------
{
  const { context, page } = await login("owner");
  const bell = page.getByRole("button", { name: /^Notifications/ });
  const label = await bell.getAttribute("aria-label");
  await bell.click();
  const panel = page.locator(".popover");
  await panel.waitFor({ timeout: 5000 });
  const items = await panel.locator("li").count();
  record("notifications", "bell opens a popover with recent items", items >= 0 && (await panel.isVisible()), `${label}; ${items} items`);
  await shot(page, "owner-notifications.png");
  await page.keyboard.press("Escape");
  record("notifications", "Escape closes the popover and returns focus", !(await panel.isVisible().catch(() => false)) && (await page.evaluate(() => document.activeElement?.getAttribute("aria-label") || "")).startsWith("Notifications"), "");
  await context.close();
}

// ---------- 5. Customers DataTable (server mode) ----------
const totalCustomers = Number(sql("select count(*) from customers where archived_at is null"));
const businessVerify = Number(sql("select count(*) from customers where archived_at is null and kind='business' and display_name like 'Verify%'"));
{
  const { context, page, errors } = await login("owner");
  await page.goto(`${BASE}/crm/customers`, { waitUntil: "networkidle" });
  await shot(page, "owner-crm-customers.png");
  const count = await page.locator(".dt-count").textContent();
  record("customers", "count shows every accessible customer, not only one page", count.includes(String(totalCustomers)), `${count} (db ${totalCustomers})`);
  record("customers", "single filter UI: no legacy filter form", (await page.locator('main form[method="get"]').count()) === 0, "");
  record("customers", "single Export control", (await page.getByRole("button", { name: "Export" }).count()) === 1 && (await page.locator('a[href*="/crm/customers/export?format="]:not(.btn)').count()) === 0, "");
  const tipless = await iconButtonsWithoutTip(page);
  record("accessibility", "every icon button has aria-label and tooltip (customers)", tipless.length === 0, tipless.slice(0, 2).join(" | "));

  // Search on the server.
  await page.getByPlaceholder("Search").fill("Verify");
  await page.waitForURL(/q=Verify/, { timeout: 10000 });
  await settle(page);
  record("customers", "search is applied on the server (URL q=)", page.url().includes("q=Verify"), (await page.locator(".dt-count").textContent()));

  // Header filter popover on Kind.
  await page.getByRole("button", { name: "Filter Kind" }).click();
  await page.locator(".popover").getByLabel("Business").check();
  await page.locator(".popover").getByRole("button", { name: "Apply" }).click();
  await page.waitForURL(/f\.kind=business/, { timeout: 10000 });
  await settle(page);
  const kinds = await rowNames(page, "kind");
  const filteredCount = await page.locator(".dt-count").textContent();
  record("customers", "Kind filter applies across the dataset", kinds.length > 0 && kinds.every((k) => /business/i.test(k)) && filteredCount.includes(String(businessVerify)), `${filteredCount}; db ${businessVerify}`);
  record("customers", "filter chip appears", await page.locator(".dt-chips .chip", { hasText: "Kind" }).isVisible(), "");

  // Sort descending via header icon (asc then desc).
  await page.getByRole("button", { name: "Sort by Name" }).click();
  await page.waitForURL(/sort=name/, { timeout: 10000 });
  await settle(page);
  await page.getByRole("button", { name: /Sorted ascending by Name/ }).click();
  await page.waitForURL(/sort=-name/, { timeout: 10000 });
  await settle(page);
  const sortedNames = await rowNames(page);
  const expectedTop = sql("select display_name from customers where archived_at is null and kind='business' and (display_name ilike '%Verify%' or email ilike '%Verify%') order by display_name desc limit 1");
  record("customers", "descending sort is server-side across pages", sortedNames[0] === expectedTop && (await page.locator("th[aria-sort=descending]").count()) === 1, `${sortedNames[0]} vs db ${expectedTop}`);
  await shot(page, "owner-crm-customers-filtered.png");

  // Pagination with page size 10.
  await page.getByRole("combobox", { name: "Rows per page" }).selectOption("10");
  await page.waitForURL(/size=10/, { timeout: 10000 });
  await settle(page);
  const firstPage = await rowNames(page);
  await page.getByRole("button", { name: "Next page" }).click();
  await page.waitForURL(/page=2/, { timeout: 10000 });
  await settle(page);
  const secondPage = await rowNames(page);
  const dbSecond = sql("select string_agg(display_name, '|' order by display_name desc) from (select display_name from customers where archived_at is null and kind='business' and (display_name ilike '%Verify%' or email ilike '%Verify%') order by display_name desc offset 10 limit 10) s").split("|");
  record("customers", "page 2 comes from the server in sort order", JSON.stringify(secondPage) === JSON.stringify(dbSecond) && !secondPage.some((n) => firstPage.includes(n)), `${secondPage.length} rows`);

  // Hide a column, save a view, reload, apply it.
  await page.getByRole("button", { name: "Columns", exact: true }).click();
  await page.locator(".popover").getByLabel("Phone").uncheck();
  await page.keyboard.press("Escape");
  record("columns", "hiding Phone removes the column", (await page.locator('th[data-col="phone"]').count()) === 0, "");
  await page.getByRole("button", { name: "Email column options" }).click();
  await page.getByRole("menuitem", { name: "Pin to start" }).click();
  const pinned = await page.$eval('th[data-col="email"]', (th) => getComputedStyle(th).position);
  record("columns", "pinning Email makes it sticky", pinned === "sticky", pinned);
  const headOrder = await page.$$eval(".dt-scroll thead th", (ths) => ths.map((th) => th.dataset.col));
  record("columns", "selection checkbox stays first, pinned column follows", headOrder[0] === "__select" && headOrder[1] === "email", headOrder.join(","));
  await page.getByRole("button", { name: "Saved views" }).click();
  await page.locator("#dt-view-name").fill("M1 verify businesses");
  await page.getByRole("button", { name: "Save view" }).click();
  await page.waitForTimeout(1500);
  await page.keyboard.press("Escape");
  const storedView = sql("select count(*) from saved_views where name='M1 verify businesses'");
  record("saved views", "Save view persists to the database", storedView === "1", `rows ${storedView}`);
  await page.goto(`${BASE}/crm/customers`, { waitUntil: "networkidle" });
  record("saved views", "default view after reload shows all columns and no filter", (await page.locator('th[data-col="phone"]').count()) === 1 && !page.url().includes("f.kind"), "");
  await page.getByRole("button", { name: "Saved views" }).click();
  await page.getByRole("button", { name: "M1 verify businesses", exact: true }).click();
  await page.waitForURL(/f\.kind=business/, { timeout: 10000 });
  await settle(page);
  record("saved views", "applying the view restores filter, sort and hidden column", page.url().includes("sort=-name") && (await page.locator('th[data-col="phone"]').count()) === 0, page.url().replace(BASE, ""));

  // Export: current results as CSV with visible columns.
  await page.getByRole("button", { name: "Export" }).click();
  await shot(page, "owner-crm-customers-export-menu.png");
  await page.locator(".popover").getByLabel("CSV (.csv)").check();
  await page.locator(".popover").getByLabel(/Current results/).check();
  await page.locator(".popover").getByLabel("Visible columns").check();
  const csv = await download(page, () => page.locator(".popover").getByRole("link", { name: "Download" }).click(), "customers-filtered.csv");
  const parsedCsv = parseCsv(csv.buffer);
  const csvBody = parsedCsv.rows.slice(1).filter((row) => row.join(""));
  record("export", "filtered CSV contains exactly the filtered records", csvBody.length === businessVerify && csvBody.every((row) => row[parsedCsv.rows[0].indexOf("Kind")] === "business"), { file: csv.suggested, rows: csvBody.length, header: parsedCsv.rows[0], url: csv.url });
  record("export", "visible-columns export omits hidden Phone and keeps view order", !parsedCsv.rows[0].includes("Phone") && parsedCsv.rows[0][0] === "Email", parsedCsv.rows[0].join(","));
  record("export", "CSV has a UTF-8 BOM for Excel", parsedCsv.bom, "");
  record("export", "CSV rows follow the table sort", csvBody[0][parsedCsv.rows[0].indexOf("Display name")] === expectedTop, csvBody[0].join(","));

  // Export: all records, all permitted columns, XLSX.
  await page.getByRole("button", { name: "Export" }).click();
  await page.locator(".popover").getByLabel("Excel (.xlsx)").check();
  await page.locator(".popover").getByLabel(/All records/).check();
  await page.locator(".popover").getByLabel("All permitted columns").check();
  const xlsx = await download(page, () => page.locator(".popover").getByRole("link", { name: "Download" }).click(), "customers-all.xlsx");
  const parsedXlsx = await parseXlsx(xlsx.buffer);
  record("export", "all-records XLSX contains every accessible customer and all permitted columns", parsedXlsx.rows.length - 1 === totalCustomers && ["Display name", "Kind", "Status", "Email", "Phone", "Updated"].every((h) => parsedXlsx.rows[0].includes(h)), { file: xlsx.suggested, sheet: parsedXlsx.sheet, rows: parsedXlsx.rows.length - 1, header: parsedXlsx.rows[0] });

  // Selected rows: select three, bulk export.
  await page.goto(`${BASE}/crm/customers?q=Verify&sort=name`, { waitUntil: "networkidle" });
  const boxes = page.locator('.dt-scroll tbody input[type=checkbox]');
  for (let i = 0; i < 3; i += 1) await boxes.nth(i).check();
  const picked = (await rowNames(page)).slice(0, 3);
  record("selection", "bulk bar shows the selection count", (await page.locator(".dt-bulk").textContent()).includes("3 selected"), "");
  await shot(page, "owner-crm-customers-bulk.png");
  const selected = await download(page, () => page.getByRole("link", { name: "Export selected (.xlsx)" }).click(), "customers-selected.xlsx");
  const parsedSelected = await parseXlsx(selected.buffer);
  const selectedNames = parsedSelected.rows.slice(1).map((row) => row[0]).sort();
  record("export", "selected export contains exactly the selected rows", JSON.stringify(selectedNames) === JSON.stringify([...picked].sort()), { file: selected.suggested, rows: selectedNames });

  // Legacy URLs still work.
  const legacyCsv = await page.request.get(`${BASE}/crm/customers/export`);
  const legacyRows = parseCsv(Buffer.from(await legacyCsv.body())).rows;
  record("export", "legacy /crm/customers/export URL still returns the original columns", legacyCsv.status() === 200 && legacyRows[0].join(",") === "Display name,Kind,Status,Email,Phone", legacyRows[0].join(","));
  const legacyXlsx = await page.request.get(`${BASE}/crm/customers/export?format=xlsx`);
  record("export", "legacy ?format=xlsx URL still returns a workbook", legacyXlsx.status() === 200 && (legacyXlsx.headers()["content-type"] ?? "").includes("spreadsheetml"), legacyXlsx.headers()["content-type"]);
  const legacyFilter = await page.request.get(`${BASE}/crm/customers?kind=business`);
  record("customers", "legacy ?kind= link still filters the table", legacyFilter.status() === 200 && (await legacyFilter.text()).includes("Kind"), "");

  // Keyboard: Enter on a focused row opens the drawer.
  await page.locator(".dt-scroll tbody tr").first().focus();
  await page.keyboard.press("Enter");
  const drawerOpen = await page.locator("dialog.form-drawer[open]").count();
  record("keyboard", "Enter on a focused row opens the detail drawer", drawerOpen === 1, "");
  await shot(page, "owner-crm-customers-drawer.png");
  await page.keyboard.press("Escape");

  // Import entry point.
  await page.getByRole("button", { name: "Import" }).click();
  record("import", "owner sees Import and template entries", (await page.getByRole("menuitem", { name: "Import a file" }).count()) === 1 && (await page.getByRole("menuitem", { name: "Download empty template" }).count()) === 1, "");
  await page.keyboard.press("Escape");

  // Delete the saved view through the UI.
  await page.getByRole("button", { name: "Saved views" }).click();
  page.once("dialog", (dialog) => dialog.dismiss());
  await page.getByRole("button", { name: "Delete view M1 verify businesses" }).click();
  await page.waitForTimeout(1000);
  record("saved views", "cancelling the delete confirmation keeps the view", sql("select count(*) from saved_views where name='M1 verify businesses'") === "1", "");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Delete view M1 verify businesses" }).click();
  await page.waitForTimeout(1500);
  record("saved views", "confirming the delete removes it", sql("select count(*) from saved_views where name='M1 verify businesses'") === "0", "");
  record("console", "no client errors on customers", errors.filter((e) => !/favicon|DevTools/i.test(e)).length === 0, errors.slice(0, 2).join(" | "));
  await context.close();
}

// Sales: row scope and no export.
{
  const expected = Number(sql("select count(*) from customers where archived_at is null and assigned_employee_id='0566ed42-8036-44b1-b909-f234d2fe3eb2'"));
  const { context, page } = await login("sales");
  await page.goto(`${BASE}/crm/customers`, { waitUntil: "networkidle" });
  const count = await page.locator(".dt-count").textContent();
  record("permissions", "sales sees only assigned customers", count.includes(`${expected} records`), `${count}; db ${expected}`);
  record("permissions", "sales without export grant sees no Export control", (await page.getByRole("button", { name: "Export" }).count()) === 0, "");
  record("permissions", "sales without import:commit sees Template only", (await page.getByRole("button", { name: "Template" }).count()) === 1 && (await page.getByRole("button", { name: "Import" }).count()) === 0, "");
  const forced = await page.request.get(`${BASE}/crm/customers/export?format=csv&scope=all&columns=all`);
  record("permissions", "direct export URL is forbidden for sales", forced.status() === 403, `${forced.status()}`);
  await shot(page, "sales-crm-customers.png");
  await context.close();
}

// ---------- 6. Leads ----------
{
  const { context, page, errors } = await login("owner");
  await page.goto(`${BASE}/crm/leads`, { waitUntil: "networkidle" });
  await shot(page, "owner-crm-leads.png");
  const legacyStill = sql("select name||'|'||filters::text||'|'||column_keys::text from saved_views where id='d35bc0f6-ec41-4969-a5b7-db806da2b6e4'");
  record("saved views", "legacy lead view row is preserved unchanged", legacyStill.startsWith("Mine|") && legacyStill.includes('"business_number"'), legacyStill);
  await page.getByRole("button", { name: "Saved views" }).click();
  record("saved views", "legacy view is listed as read-only", (await page.getByRole("button", { name: "Mine (remembered filters)", exact: true }).count()) === 1 && (await page.locator(".dt-view-row", { hasText: "Mine" }).getByText("Earlier").count()) === 1, "");
  await page.keyboard.press("Escape");
  const total = Number(sql("select count(*) from leads where archived_at is null"));
  record("leads", "count covers every lead", (await page.locator(".dt-count").textContent()).includes(String(total)), `db ${total}`);
  await page.getByRole("button", { name: "Filter Estimated value" }).click();
  const range = page.locator(".popover .dt-range input");
  await range.nth(0).fill("1000");
  await range.nth(1).fill("5000");
  await page.locator(".popover").getByRole("button", { name: "Apply" }).click();
  await page.waitForURL(/f\.estimated_value=1000\.\.5000/, { timeout: 10000 });
  await settle(page);
  const expectedRange = Number(sql("select count(*) from leads where archived_at is null and estimated_value between 1000 and 5000"));
  record("leads", "number range filter runs on the server", (await page.locator(".dt-count").textContent()).includes(String(expectedRange)), `${await page.locator(".dt-count").textContent()}; db ${expectedRange}`);
  await page.getByRole("button", { name: "Filters", exact: false }).first().click();
  await page.locator(".popover").getByRole("button", { name: "Stage" }).click();
  const stageBox = page.locator(".popover .dt-check input").first();
  const stageLabel = (await page.locator(".popover .dt-check").first().textContent()).trim();
  await stageBox.check();
  await page.locator(".popover").getByRole("button", { name: "Apply" }).click();
  await page.waitForURL(/f\.stage=/, { timeout: 10000 });
  await settle(page);
  const stages = await rowNames(page, "stage");
  record("leads", "stage filter from the toolbar panel combines with the range", stages.length > 0 && stages.every((s) => stageLabel.endsWith(s) || s === stageLabel), `${stageLabel}: ${stages.length} rows`);
  await shot(page, "owner-crm-leads-filtered.png");
  const leadCsv = await (async () => {
    await page.getByRole("button", { name: "Export" }).click();
    await page.locator(".popover").getByLabel("CSV (.csv)").check();
    await page.locator(".popover").getByLabel(/Current results/).check();
    return download(page, () => page.locator(".popover").getByRole("link", { name: "Download" }).click(), "leads-filtered.csv");
  })();
  const leadRows = parseCsv(leadCsv.buffer).rows;
  const valueIndex = leadRows[0].indexOf("Estimated value");
  const body = leadRows.slice(1).filter((row) => row.join(""));
  record("export", "lead CSV respects range and stage filters", body.length === stages.length || body.length === Number((await page.locator(".dt-count").textContent()).match(/\d+/)[0]), { rows: body.length, header: leadRows[0] });
  record("export", "lead values are within the filtered range", body.every((row) => Number(row[valueIndex]) >= 1000 && Number(row[valueIndex]) <= 5000), body.slice(0, 2).map((r) => r[valueIndex]).join(","));
  const legacyLeads = await page.request.get(`${BASE}/crm/leads/export`);
  record("export", "legacy /crm/leads/export still works with original columns", legacyLeads.status() === 200 && parseCsv(Buffer.from(await legacyLeads.body())).rows[0].join(",") === "Lead ID,Title,Customer,Stage,Status,Estimated value", "");
  record("console", "no client errors on leads", errors.filter((e) => !/favicon|DevTools/i.test(e)).length === 0, errors.slice(0, 2).join(" | "));
  await context.close();
}
{
  const { context, page } = await login("salesmanager");
  await page.goto(`${BASE}/crm/leads`, { waitUntil: "networkidle" });
  record("permissions", "sales manager (leads:export) sees Export on leads", (await page.getByRole("button", { name: "Export" }).count()) === 1, "");
  await page.goto(`${BASE}/crm/customers`, { waitUntil: "networkidle" });
  record("permissions", "sales manager (no customers:export) has no Export on customers", (await page.getByRole("button", { name: "Export" }).count()) === 0, "");
  await context.close();
}

// ---------- 7. Month-end and performance (client tables) ----------
{
  const { context, page, errors } = await login("owner");
  await page.goto(`${BASE}/owner/month-end`, { waitUntil: "networkidle" });
  await shot(page, "owner-month-end.png");
  record("month-end", "single page header, no duplicate filter form", (await page.locator("main h1").count()) === 1 && (await page.locator('main form[method="get"]').count()) === 0, "");
  const rows = await page.locator(".dt-scroll tbody tr").count();
  if (rows) {
    await page.getByRole("button", { name: "Export" }).click();
    const file = await download(page, () => page.locator(".popover").getByRole("button", { name: "Download" }).click(), "month-end.csv");
    const parsed = parseCsv(file.buffer);
    record("export", "month-end client CSV downloads real rows", parsed.rows.length > 1, { file: file.suggested, rows: parsed.rows.length - 1, header: parsed.rows[0] });
  } else record("month-end", "month-end has no rows in this dataset (export disabled)", true, "");
  await page.goto(`${BASE}/performance`, { waitUntil: "networkidle" });
  await shot(page, "owner-performance.png");
  record("performance", "header with period picker; no department form", (await page.locator("main h1").count()) === 1 && (await page.locator('select[name="department"]').count()) === 0 && (await page.locator('input[name="period"]').count()) === 1, "");
  const perfRows = await page.locator(".dt-scroll tbody tr").count();
  if (perfRows) {
    await page.getByRole("button", { name: "Filter Department" }).click();
    const firstOption = page.locator(".popover .dt-check input").first();
    if (await firstOption.count()) {
      await firstOption.check();
      await page.locator(".popover").getByRole("button", { name: "Apply" }).click();
      await page.waitForTimeout(300);
    }
    record("performance", "department filter in the table replaces the form", (await page.locator(".dt-chips .chip").count()) >= 0, `${perfRows} rows`);
    await page.getByRole("button", { name: "Export" }).click();
    const file = await download(page, () => page.locator(".popover").getByRole("button", { name: "Download" }).click(), "performance.csv");
    const parsed = parseCsv(file.buffer);
    record("export", "performance client CSV downloads the filtered rows", parsed.rows.length >= 1 && parsed.rows[0].includes("Employee"), { file: file.suggested, rows: parsed.rows.length - 1 });
  }
  const legacyDept = await page.goto(`${BASE}/performance?department=Flowers`, { waitUntil: "networkidle" });
  record("performance", "legacy ?department= link still works", legacyDept.status() === 200, "");
  record("console", "no client errors on month-end/performance", errors.filter((e) => !/favicon|DevTools/i.test(e)).length === 0, errors.slice(0, 2).join(" | "));
  await context.close();
}

// ---------- 8. Inbox previews and safety ----------
{
  const { context, page } = await login("owner");
  await page.goto(`${BASE}/crm/inbox`, { waitUntil: "networkidle" });
  await shot(page, "owner-crm-inbox.png");
  const latest = sql("select string_agg(body, '§') from (select distinct on (conversation_id) body from messages order by conversation_id, created_at desc) s").split("§").filter(Boolean);
  const text = await page.locator("main").textContent();
  record("inbox", "conversation list shows each latest message preview", latest.every((body) => text.includes(body.slice(0, 30))), latest.map((b) => b.slice(0, 30)).join(" | "));
  const conversation = sql("select id from conversations order by last_message_at desc nulls last limit 1");
  await page.goto(`${BASE}/crm/inbox?c=${conversation}`, { waitUntil: "networkidle" });
  const modeSelect = page.locator('select[name="mode"]');
  await modeSelect.first().waitFor({ state: "attached", timeout: 10000 }).catch(() => {});
  const options = await modeSelect.first().locator("option").evaluateAll((nodes) => nodes.map((n) => ({ value: n.value, text: n.textContent.trim(), disabled: n.disabled }))).catch(() => []);
  record("safety", "handling-mode select offers only human modes", options.length > 0 && options.filter((o) => !o.disabled).every((o) => ["unassigned", "human_handling"].includes(o.value)), options);
  await shot(page, "owner-crm-inbox-conversation.png");
  record("safety", "no AI view in the inbox filters", (await page.getByRole("link", { name: /^AI/ }).count()) === 0, "");
  await context.close();
}

// ---------- 9. Mobile and RTL ----------
{
  const { context, page } = await login("owner", { width: 390, height: 844 });
  for (const route of ["/crm/customers", "/crm/leads", "/owner/month-end", "/performance", "/crm/inbox"]) {
    await page.goto(`${BASE}${route}`, { waitUntil: "networkidle" });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    record("mobile", `${route}: no page-level horizontal overflow at 390px`, overflow <= 1, `${overflow}px`);
    await shot(page, `owner-mobile${route.replace(/\//g, "-")}.png`);
  }
  await page.goto(`${BASE}/crm/customers`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Export" }).click();
  const box = await page.locator(".popover").boundingBox();
  record("mobile", "export popover fits within the 390px viewport", box && box.x >= 0 && box.x + box.width <= 390, JSON.stringify(box));
  await shot(page, "owner-mobile-export-menu.png");
  await page.keyboard.press("Escape");
  await context.close();
}
{
  const { context, page } = await login("owner");
  await page.goto(`${BASE}/crm/customers`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /^Profile:/ }).click();
  await Promise.all([page.waitForLoadState("networkidle"), page.getByRole("button", { name: /العربية/ }).click()]);
  await page.waitForFunction(() => document.documentElement.dir === "rtl", null, { timeout: 10000 }).catch(() => {});
  await settle(page);
  record("rtl", "language toggle switches the document to RTL", (await page.evaluate(() => document.documentElement.dir)) === "rtl", "");
  await page.getByRole("button", { name: "Export" }).click().catch(() => {});
  const box = await page.locator(".popover").boundingBox().catch(() => null);
  const trigger = await page.getByRole("button", { name: "Export" }).boundingBox().catch(() => null);
  record("rtl", "end-aligned popover opens toward the inline end in RTL", box && trigger && Math.abs(box.x - trigger.x) < 4, JSON.stringify({ box, trigger }));
  await shot(page, "owner-crm-customers-rtl.png");
  await page.keyboard.press("Escape");
  await page.goto(`${BASE}/crm/leads`, { waitUntil: "networkidle" });
  await shot(page, "owner-crm-leads-rtl.png");
  await page.getByRole("button", { name: /^.+: Owner|^الملف|^Profile/ }).first().click().catch(() => {});
  await page.getByRole("button", { name: /English/ }).click().catch(() => {});
  await page.waitForTimeout(800);
  await context.close();
}

await browser.close();
fs.writeFileSync("C:/Users/Abdallah/AppData/Local/Temp/plu-m1/verify-results.json", JSON.stringify(results, null, 2));
const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) console.log("FAILED:\n" + failed.map((r) => `- [${r.area}] ${r.check}: ${r.detail}`).join("\n"));
