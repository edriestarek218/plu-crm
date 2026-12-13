import { openWorkspace, signOut } from "./workspace";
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

test("owner manages a customer and a contact, and other roles stay outside", async ({ page }) => {
  await mkdir(shots, { recursive: true });
  const name = `Review Guest ${Date.now().toString().slice(-6)}`;
  await signIn(page, "owner@plu.local", "owner-plu-dev");
  await openWorkspace(page,"Customers");
  await expect(page.getByRole("heading", { name: "Customers" })).toBeVisible();
  await page.getByRole("button", { name: "Create customer" }).click();
  await page.getByLabel("Display name").fill(name);
  await page.getByRole("textbox", { name: "Phone", exact: true }).fill("+966 55 000 1122");
  await page.getByRole("dialog", { name: "Create customer" }).getByRole("button", { name: "Create customer" }).click();
  await expect(page.getByRole("heading", { name })).toBeVisible();
  const profile = page.url();
  await page.getByRole("navigation", { name: "Customer sections" }).getByRole("link", { name: "Contacts" }).click();
  await expect(page.getByRole("button", { name: "Add contact" })).toBeVisible();
  await page.getByRole("textbox", { name: "Name", exact: true }).fill("Guest desk");
  await page.getByRole("textbox", { name: "Role", exact: true }).fill("Buyer");
  await page.getByLabel("Primary contact").check();
  await page.getByRole("button", { name: "Add contact" }).click();
  await expect(page.getByRole("heading", { name: "Guest desk" })).toBeVisible();
  await page.screenshot({ path: path.join(shots, "phase04a-profile-desktop.png"), fullPage: true });

  await openWorkspace(page,"Customers");
  await page.getByRole("textbox", { name: "Search", exact: true }).fill(name);
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByRole("cell", { name })).toBeVisible();
  await page.screenshot({ path: path.join(shots, "phase04a-customers-desktop.png"), fullPage: true });
  await page.setViewportSize({ width: 820, height: 1100 });
  await page.screenshot({ path: path.join(shots, "phase04a-customers-tablet.png"), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: path.join(shots, "phase04a-customers-mobile.png"), fullPage: true });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByRole("button", { name: "العربية" }).click();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await page.screenshot({ path: path.join(shots, "phase04a-customers-rtl.png"), fullPage: true });

  await page.goto(`/crm/contacts?q=${encodeURIComponent(name)}`);
  await expect(page.getByRole("row", { name: new RegExp(`Guest desk.*${name}`) })).toBeVisible();
  await page.screenshot({ path: path.join(shots, "phase04a-contacts.png"), fullPage: true });

  await signOut(page);
  await signIn(page, "sales@plu.local", "sales-plu-dev");
  await page.goto(profile);
  await expect(page.getByRole("heading", { name: "This workspace is closed" })).toBeVisible();

  await signOut(page);
  await signIn(page, "finance@plu.local", "finance-plu-dev");
  await page.goto("/crm/customers");
  await expect(page.getByRole("heading", { name: "This workspace is closed" })).toBeVisible();
});
