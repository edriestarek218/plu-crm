import { openWorkspace } from "./workspace";
import { expect, test } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";

const shots = path.resolve("..", "docs", "screenshots");

test("owner opens analytics and operations without inventing a trend", async ({ page }) => {
  await mkdir(shots, { recursive: true });
  await page.goto("/login");
  await page.getByLabel("Email").fill("owner@plu.local");
  await page.getByLabel("Password").fill("owner-plu-dev");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Good day/ })).toBeVisible();

  await openWorkspace(page,"Analytics");
  await expect(page.getByRole("heading", { name: "Activity" })).toBeVisible();
  await expect(page.getByText("not employee scores")).toBeVisible();
  await page.screenshot({ path: path.join(shots, "phase06-analytics-desktop.png"), fullPage: true });

  await openWorkspace(page,"Background jobs");
  await expect(page.getByRole("heading", { name: "Operations" })).toBeVisible();
  await page.screenshot({ path: path.join(shots, "phase06-operations-desktop.png"), fullPage: true });

  await openWorkspace(page,"Access");
  await page.getByRole("button",{name:"Add an account"}).click();
  await expect(page.getByRole("button", { name: "Generate password" })).toBeVisible();
  await page.screenshot({ path: path.join(shots, "phase06-access-desktop.png"), fullPage: true });
  await page.getByRole("button", { name: "Generate password" }).click();
  await expect(page.getByLabel("Temporary password, optional")).toHaveValue(/^.{20}$/);
});
