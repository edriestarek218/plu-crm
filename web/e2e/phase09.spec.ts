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

test("sales operations keeps order references separate from finance costs", async ({ page }) => {
  await signIn(page, "sales@plu.local", "sales-plu-dev");
  await page.goto("/sales");
  await expect(page.getByRole("heading", { name: "Sales" })).toBeVisible();
  await expect(page.getByText("An invoice reference does not move a lead to Won.")).toBeVisible();
  await page.getByRole("navigation", { name: "Sales" }).getByRole("link", { name: "Order references" }).click();
  await expect(page.getByRole("heading", { name: "Order references" })).toBeVisible();
  await expect(page.getByText("PLU does not reserve inventory.")).toBeVisible();
  await page.goto("/sales/evidence");
  await expect(page.getByRole("heading", { name: "Operational evidence" })).toBeVisible();
  await page.goto("/sales/handover");
  await expect(page.getByRole("heading", { name: "Handover" })).toBeVisible();
  await page.goto("/sales/targets");
  await expect(page.getByRole("heading", { name: "Targets" })).toBeVisible();
  await expect(page.getByText("nothing is assumed when no target is approved")).toBeVisible();
  await page.goto("/finance/exceptions");
  await expect(page.getByRole("heading", { name: "This workspace is closed" })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/sales");
  await expect(page.getByRole("navigation", { name: "Sales" })).toBeVisible();
});
