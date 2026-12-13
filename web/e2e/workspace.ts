import { expect, type Page } from "@playwright/test";

export async function openWorkspace(page:Page,label:string) {
  await page.getByTitle("Search workspaces").click();
  const search=page.getByRole("dialog",{name:"Search workspaces"});
  await search.getByRole("textbox").fill(label);
  await search.getByRole("link").filter({hasText:label}).first().click();
}

export async function signOut(page:Page) {
  if(await page.locator(".bar-tools").isVisible()) await page.locator(".bar-tools button:has(.avatar)").click();
  await Promise.all([
    page.waitForURL("**/login"),
    page.getByRole("button",{name:/Sign out|تسجيل الخروج/}).click(),
  ]);
  await expect(page.getByRole("heading",{name:"Sign in",exact:true})).toBeVisible();
}

export async function switchUser(page:Page,role:"studio"|"owner") {
  await page.goto("/login");
  await page.getByLabel("Email").fill(role+"@plu.local");
  await page.getByLabel("Password").fill("owner-plu-dev");
  await page.getByRole("button",{name:"Sign in"}).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  await page.goto("/");
  await expect(page.getByRole("heading",{name:/Good day/})).toBeVisible();
}
