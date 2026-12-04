import { chromium } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";

const [phase, port] = process.argv.slice(2);
if (!["before", "after"].includes(phase) || !/^\d+$/.test(port)) throw Error("Supply before or after and an isolated test server port.");
const folder = "../docs/screenshots/redesign/" + phase;
await mkdir(folder, { recursive: true });
const browser = await chromium.launch({channel: process.env.PLU_BROWSER_CHANNEL || undefined});
try {
  const page = await browser.newPage({ baseURL: "http://127.0.0.1:" + port, viewport: { width: 1440, height: 900 } });
  await page.goto("/login");
  await page.screenshot({caret:"initial",path: folder+"/login.png"});
  await page.getByLabel("Email").fill("owner@plu.local");
  await page.getByLabel("Password", {exact:true}).fill("owner-plu-dev");
  await page.getByRole("button",{name:"Sign in",exact:true}).click();
  await page.waitForURL(url=>url.pathname==="/");
  const metrics = [];
  for (const route of ["/","/crm/customers","/crm/contacts","/crm/leads","/crm/pipeline","/crm/tasks","/crm/follow-ups","/crm/inbox","/crm/tickets","/crm/channels","/crm/notifications","/sales","/sales/orders","/sales/evidence","/sales/handover","/sales/targets","/finance","/finance/invoices","/finance/exceptions","/finance/missing-invoices","/finance/reconciliation","/finance/signoff","/finance/chocolate","/finance/reports","/exchange","/analytics","/admin/access","/admin/operations","/settings/organization","/crm/customers/new","/crm/leads/new","/crm/tickets/new","/crm/inbox/new","/exchange/profiles","/exchange/history","/exchange/import","/exchange/export","/account/password","/denied"]) {
    const response = await page.goto(route);
    await page.locator("main h1").first().waitFor();
    await page.screenshot({caret:"initial",path: folder+"/"+(route.slice(1).replaceAll("/","-")||"dashboard")+".png"});
    metrics.push(await page.evaluate(({route,status})=>({route,status,heading:document.querySelector("main h1")?.textContent, width:document.documentElement.scrollWidth,domReadyMs:performance.getEntriesByType("navigation")[0].domContentLoadedEventEnd,requests:performance.getEntriesByType("resource").length}),{route,status:response.status()}));
  }
  for(const [name,width,height] of [["tablet",820,1180],["mobile",390,844]]) {
    await page.setViewportSize({width,height});
    await page.goto("/");
    await page.locator("main h1").first().waitFor();
    await page.screenshot({caret:"initial",path:folder+"/dashboard-"+name+".png"});
    if(phase==="after"){
      await page.getByRole("button",{name:"Menu",exact:true}).click();
      await page.getByRole("dialog",{name:"Navigation"}).waitFor();
      await page.keyboard.press("Escape");
      await page.getByRole("button",{name:"العربية"}).click();
      await page.waitForFunction(()=>document.documentElement.dir==="rtl");
      for(const route of ["/","/crm/customers","/crm/leads","/crm/inbox","/sales","/finance","/analytics","/admin/access","/settings/organization","/exchange"]){
        await page.goto(route);
        await page.locator("main h1").first().waitFor();
        await page.screenshot({caret:"initial",path:folder+"/"+(route.slice(1).replaceAll("/","-")||"dashboard")+"-"+name+"-rtl.png"});
        metrics.push(await page.evaluate(({route,width})=>({route,viewport:width,dir:document.dir,scrollWidth:document.documentElement.scrollWidth}),{route,width}));
      }
      await page.getByRole("button",{name:"English"}).click();
      await page.waitForFunction(()=>document.documentElement.dir==="ltr");
    }
  }
  await writeFile(folder+"/observations.json",JSON.stringify(metrics,null,2));
} finally { await browser.close(); }

