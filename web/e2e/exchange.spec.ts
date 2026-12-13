import { openWorkspace, signOut } from "./workspace";
import { expect, test } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const shots = path.resolve("..", "docs", "screenshots");

async function signIn(page: import("@playwright/test").Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

test("owner imports a mapped invoice and sales cannot open the exchange", async ({ page }) => {
  await mkdir(shots, { recursive: true });
  await mkdir("test-results", { recursive: true });
  await signIn(page, "owner@plu.local", "owner-plu-dev");
  await openWorkspace(page,"Import / export");
  await expect(page.getByRole("heading", { name: "Import and export" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Customers", exact: true })).toBeVisible();
  await page.screenshot({ path: path.join(shots, "phase03-exchange.png"), fullPage: true });

  await page.getByRole("link", { name: "Mapping profiles" }).click();
  await page.getByLabel("Profile name").fill("Browser source");
  await page.getByLabel("External source name").fill("Browser export");
  await page.getByLabel("Format").selectOption("csv");
  await page.getByLabel("Source header for Invoice Number").fill("Invoice Number");
  await page.getByLabel("Source header for Department").fill("Department");
  await page.getByLabel("Source header for amount").fill("Amount");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByText("Profile saved.")).toBeVisible();
  await page.screenshot({ path: path.join(shots, "phase03-profiles.png"), fullPage: true });

  const file = path.join("test-results", "phase03-browser-import.csv");
  await writeFile(file, "Invoice Number,Department,Amount\nE2E-EX-1,Flowers,42.5\n");
  await page.goto("/exchange/import");
  const profileValue = await page.locator("select[name=profileId] option", { hasText: "Browser source" }).last().getAttribute("value");
  await page.locator("select[name=profileId]").selectOption(profileValue ?? "");
  await page.locator("input[type=file]").setInputFiles(file);
  await page.getByRole("button", { name: "Validate file" }).click();
  await expect(page.getByRole("heading", { name: "Preview" })).toBeVisible();
  await expect(page.getByText("E2E-EX-1")).toBeVisible();
  await page.screenshot({ path: path.join(shots, "phase03-import-preview.png"), fullPage: true });
  await page.getByRole("button", { name: "Confirm import" }).click();
  await expect(page.getByRole("heading", { name: "Import history" })).toBeVisible();
  await expect(page.getByText(/record/)).toBeVisible();
  await expect(page.getByRole("cell", { name: "phase03-browser-import.csv" }).first()).toBeVisible();
  await page.screenshot({ path: path.join(shots, "phase03-history.png"), fullPage: true });

  await page.goto("/finance/invoices");
  await expect(page.getByText("E2E-EX-1")).toBeVisible();
  await expect(page.getByText("5783.092")).toBeVisible();

  await page.getByRole("button", { name: "العربية" }).click();
  await expect.poll(async () => (await page.context().cookies()).find((cookie) => cookie.name === "plu_dir")?.value).toBe("rtl");
  await page.goto("/exchange");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await page.screenshot({ path: path.join(shots, "phase03-exchange-rtl.png"), fullPage: true });
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await page.waitForLoadState("networkidle");
  await signOut(page);
  await signIn(page, "sales@plu.local", "sales-plu-dev");
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Good day, Sales" })).toBeVisible();
  await page.goto("/exchange");
  await expect(page.getByRole("heading", { name: "This workspace is closed" })).toBeVisible();
  await page.screenshot({ path: path.join(shots, "phase03-denied.png"), fullPage: true });
});
