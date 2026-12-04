import { expect, it } from "vitest";
import { canManageStudio, canSeeFinance, hasGrant, type Session } from "./access";
import { technicalSession } from "@/test/technical-session";

const owner:Session={roles:["owner"],grants:["studio:read","studio:write","formula:publish","finance.invoices:read","organization.users:write"],userId:"owner",email:"",name:"Owner",sessionId:"session",organizationId:"tenant",organizationName:"",synthetic:true};

it("denies legacy studio grants to an owner while preserving employee administration",()=>{
  expect(canManageStudio(owner)).toBe(false);
  expect(hasGrant(owner,"studio","read")).toBe(false);
  expect(hasGrant(owner,"organization.users","write")).toBe(true);
});

it("isolates technical administration from the client ledger even with a stale business grant",()=>{
  const technical=technicalSession(owner);
  technical.grants.push("finance.invoices:read");
  expect(canManageStudio(technical)).toBe(true);
  expect(canSeeFinance(technical)).toBe(false);
  expect(canManageStudio({...technical,organizationId:null})).toBe(false);
});
