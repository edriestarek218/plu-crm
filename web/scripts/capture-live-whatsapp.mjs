import { resolve } from "node:path";
import { chromium } from "@playwright/test";

const [conversationId, ticketId, customerId] = process.argv.slice(2);
if (!conversationId || !ticketId || !customerId) throw new Error("Pass conversation, ticket, and customer IDs");
const email = process.env.PLU_ACCEPTANCE_EMAIL;
const password = process.env.PLU_ACCEPTANCE_PASSWORD;
if (!email || !password) throw new Error("Set PLU_ACCEPTANCE_EMAIL and PLU_ACCEPTANCE_PASSWORD for an authorized Owner account");

const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 1 });
  async function maskPhoneNumbers() {
    await page.evaluate(() => {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode;
        node.textContent = node.textContent?.replace(/\+?\d{10,15}/g, (phone) => `***${phone.slice(-4)}`) ?? "";
      }
      for (const input of document.querySelectorAll("input")) {
        input.value = input.value.replace(/\+?\d{10,15}/g, (phone) => `***${phone.slice(-4)}`);
      }
    });
  }
  await page.goto("http://127.0.0.1:3100/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("http://127.0.0.1:3100/", { timeout: 15_000 });

  const prefix = resolve("../docs/screenshots");
  await page.goto(`http://127.0.0.1:3100/crm/inbox/${conversationId}`);
  await page.getByText("بوكيه احمر", { exact: true }).first().waitFor({ state: "visible", timeout: 20_000 });
  const inboxText = await page.locator("body").innerText();
  const inboxVisible = inboxText.includes("بوكيه احمر");
  await maskPhoneNumbers();
  await page.screenshot({ path: resolve(prefix, "whatsapp-live-inbox.png"), fullPage: true });

  await page.goto(`http://127.0.0.1:3100/crm/tickets/${ticketId}`);
  await page.getByRole("heading", { name: "WhatsApp request details" }).waitFor({ state: "visible", timeout: 20_000 });
  const ticketText = await page.locator("body").innerText();
  const detailsVisible = ticketText.includes("WhatsApp request details");
  const budgetVisible = ticketText.includes("500");
  const missingCityVisible = ticketText.includes("Still needed: city");
  await maskPhoneNumbers();
  await page.screenshot({ path: resolve(prefix, "whatsapp-live-ticket.png"), fullPage: true });

  await page.goto(`http://127.0.0.1:3100/crm/customers/${customerId}`);
  await page.getByRole("heading", { name: "Sondos" }).waitFor({ state: "visible", timeout: 20_000 });
  const customerVisible = (await page.locator("body").innerText()).includes("Sondos");
  await maskPhoneNumbers();
  await page.screenshot({ path: resolve(prefix, "whatsapp-live-customer.png"), fullPage: true });

  await page.goto(`http://127.0.0.1:3100/crm/customers/${customerId}?tab=conversations`);
  await page.getByRole("link", { name: /CN-00001/ }).waitFor({ state: "visible", timeout: 20_000 });
  const customerConversationVisible = (await page.locator("body").innerText()).includes("CN-00001");
  await maskPhoneNumbers();
  await page.screenshot({ path: resolve(prefix, "whatsapp-live-customer-conversations.png"), fullPage: true });

  await page.goto(`http://127.0.0.1:3100/crm/customers/${customerId}?tab=tickets`);
  await page.getByRole("link", { name: /TK-00001/ }).waitFor({ state: "visible", timeout: 20_000 });
  const customerTicketVisible = (await page.locator("body").innerText()).includes("TK-00001");
  await maskPhoneNumbers();
  await page.screenshot({ path: resolve(prefix, "whatsapp-live-customer-tickets.png"), fullPage: true });

  console.log(JSON.stringify({ inboxVisible, detailsVisible, budgetVisible, missingCityVisible, customerVisible, customerConversationVisible, customerTicketVisible }));
  if (![inboxVisible, detailsVisible, budgetVisible, missingCityVisible, customerVisible, customerConversationVisible, customerTicketVisible].every(Boolean)) process.exitCode = 1;
} finally {
  await browser.close();
}
