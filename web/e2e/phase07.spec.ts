import { expect, test } from "@playwright/test";

async function signIn(page: import("@playwright/test").Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Good day/ })).toBeVisible();
}

test("finance workspace opens the verified operations and keeps sales out of costs", async ({ page }) => {
  await signIn(page, "finance@plu.local", "finance-plu-dev");
  await page.goto("/finance");
  await expect(page.getByRole("heading", { name: "Finance" })).toBeVisible();
  await expect(page.getByText("A match count does not approve an invoice.")).toBeVisible();
  const template = await page.request.get("/exchange/template");
  expect(template.status()).toBe(200);
  expect(await template.text()).toContain("Department");
  await page.getByRole("navigation", { name: "Finance" }).getByRole("link", { name: "Review queue" }).click();
  await expect(page.getByRole("heading", { name: "Review queue · Exceptions" })).toBeVisible();
  await page.goto("/finance/missing-invoices");
  await expect(page.getByRole("heading", { name: "Missing invoice control" })).toBeVisible();
  await page.goto("/finance/reconciliation");
  await expect(page.getByRole("heading", { name: "Reconciliation" })).toBeVisible();
  await page.goto("/finance/chocolate");
  await expect(page.getByRole("heading", { name: "Chocolate product lines" })).toBeVisible();
  await expect(page.getByText("Line total = quantity × net sales.")).toBeVisible();
  await page.goto("/finance/signoff");
  await expect(page.getByRole("heading", { name: "Finance signoff" })).toBeVisible();
  await expect(page.getByText("Approval is an explicit action.")).toBeVisible();
  await page.goto("/finance/reports?range=last_30_days");
  await expect(page.getByRole("heading", { name: "Trends" })).toBeVisible();
  await expect(page.getByText("Exceptions detected")).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/finance");
  await expect(page.getByRole("navigation", { name: "Finance" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Finance" })).toBeVisible();
});

test("sales cannot open finance exceptions or export invoice costs", async ({ page }) => {
  await signIn(page, "sales@plu.local", "sales-plu-dev");
  await page.goto("/finance/exceptions");
  await expect(page.getByRole("heading", { name: "This workspace is closed" })).toBeVisible();
  await page.goto("/finance/reports");
  await expect(page.getByRole("heading", { name: "This workspace is closed" })).toBeVisible();
  const response = await page.request.get("/finance/invoices/export");
  expect(response.status()).toBe(403);
});
