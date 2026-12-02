import { expect, test } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";

const shots = path.resolve("..", "docs", "screenshots");

async function signIn(page: import("@playwright/test").Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: /Good day/ })).toBeVisible();
}

test("owner records a conversation and a ticket without sending anything", async ({ page }) => {
  await mkdir(shots, { recursive: true });
  const stamp = Date.now().toString().slice(-6);
  const subject = `Van question ${stamp}`;
  const ticketSubject = `Cracked vase ${stamp}`;
  await signIn(page, "owner@plu.local", "owner-plu-dev");

  await page.getByRole("navigation", { name: "Workspaces" }).getByRole("link", { name: "Inbox", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Unified inbox" })).toBeVisible();
  await page.getByRole("link", { name: "Record a conversation" }).click();
  await page.getByLabel("Subject").fill(subject);
  await page.getByRole("button", { name: "Create conversation" }).click();
  await expect(page.getByRole("heading", { name: subject })).toBeVisible();
  await expect(page.getByText("Recorded locally")).toBeVisible();

  await page.getByLabel("What happened").fill("The guest asked about the afternoon van.");
  await page.getByLabel("Direction").selectOption("in");
  await page.getByRole("button", { name: "Record communication" }).click();
  await expect(page.getByText("The guest asked about the afternoon van.")).toBeVisible();
  await expect(page.getByText("Nothing was delivered to an external provider.")).toBeVisible();

  await page.getByLabel("What happened").fill("Draft reply for the desk.");
  await page.getByLabel("Direction").selectOption("out");
  await page.getByRole("button", { name: "Save draft" }).click();
  await expect(page.getByText("Local draft")).toBeVisible();
  await page.screenshot({ path: path.join(shots, "phase05-inbox-desktop.png"), fullPage: true });
  await page.setViewportSize({ width: 820, height: 1100 });
  await page.screenshot({ path: path.join(shots, "phase05-inbox-tablet.png"), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: path.join(shots, "phase05-inbox-mobile.png"), fullPage: true });
  await page.setViewportSize({ width: 1280, height: 800 });

  await page.getByRole("link", { name: "Tickets", exact: true }).click();
  await page.getByRole("link", { name: "Create ticket" }).click();
  await page.getByLabel("Subject").fill(ticketSubject);
  await page.getByLabel("Description").fill("The guest reported a cracked vase.");
  await page.getByRole("button", { name: "Create ticket" }).click();
  await expect(page.getByRole("heading", { name: ticketSubject })).toBeVisible();
  await page.getByLabel("Priority").selectOption({ label: "High" });
  await page.getByLabel("Status").selectOption({ label: "In progress" });
  await page.getByRole("button", { name: "Save ticket" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  await page.getByLabel("Status").selectOption({ label: "Resolved" });
  await page.getByLabel("Resolution summary").fill("A replacement was arranged.");
  await page.getByRole("button", { name: "Save ticket" }).click();
  await expect(page.getByText("Resolution: A replacement was arranged.")).toBeVisible();
  await page.getByLabel("Status").selectOption({ label: "Reopened" });
  await page.getByLabel("Reopen reason").fill("The replacement was also cracked.");
  await page.getByRole("button", { name: "Save ticket" }).click();
  await expect(page.getByText("Reopen reason: The replacement was also cracked.")).toBeVisible();
  await page.screenshot({ path: path.join(shots, "phase05-ticket-desktop.png"), fullPage: true });

  await page.goto("/crm/tickets?board=1");
  await expect(page.getByRole("heading", { name: "Tickets" })).toBeVisible();
  await page.screenshot({ path: path.join(shots, "phase05-ticket-board.png"), fullPage: true });

  await page.getByRole("button", { name: "العربية" }).click();
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await page.screenshot({ path: path.join(shots, "phase05-tickets-rtl.png"), fullPage: true });

  await page.getByRole("button", { name: "Sign out" }).click();
  await signIn(page, "finance@plu.local", "finance-plu-dev");
  await page.goto("/crm/inbox");
  await expect(page.getByRole("heading", { name: "This workspace is closed" })).toBeVisible();
  await page.goto("/crm/tickets");
  await expect(page.getByRole("heading", { name: "This workspace is closed" })).toBeVisible();
  await page.goto("/admin/access");
  await expect(page.getByRole("heading", { name: "This workspace is closed" })).toBeVisible();
});

test("owner opens users and access", async ({ page }) => {
  await signIn(page, "owner@plu.local", "owner-plu-dev");
  await page.getByRole("navigation", { name: "Workspaces" }).getByRole("link", { name: "Access", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Users and access" })).toBeVisible();
  await expect(page.getByText("Active accounts:")).toBeVisible();
  await page.screenshot({ path: path.join(shots, "phase05-access-desktop.png"), fullPage: true });
});
