import { expect, it } from "vitest";
import { extractRequirements } from "./whatsapp-tickets";

it("extracts structured requirements and missing fields from a WhatsApp body", async () => {
  const result = await extractRequirements(
    "I need a bouquet delivery tomorrow in Riyadh with budget SAR 500",
    "Noura",
  );
  expect(result.fields.request_type).toBeTruthy();
  expect(result.fields.delivery_date?.toLowerCase()).toContain("tomorrow");
  expect(result.fields.city?.toLowerCase()).toContain("riyadh");
  expect(result.fields.budget).toBe("500");
  expect(result.missing).toEqual([]);
  expect(result.adapterKey).toBe("rules");
});

it("lists missing fields when the message is incomplete", async () => {
  const result = await extractRequirements("Hello, I have a question", "Guest");
  expect(result.missing.length).toBeGreaterThan(0);
  expect(result.followUpQuestion).toContain("please share");
});

it("extracts Arabic bouquet timing and Egyptian-pound budget without inventing a city", async () => {
  const result = await extractRequirements("عايزه بوكيه بكره و البادجيت الى معايا ٥٠٠ جنيه", "Sondos");
  expect(result.fields.request_type).toBe("bouquet");
  expect(result.fields.delivery_date).toBe("بكره");
  expect(result.fields.budget).toBe("500");
  expect(result.fields.budget_currency).toBe("EGP");
  expect(result.fields.customer_name).toBe("Sondos");
  expect(result.missing).toEqual(["city"]);
  expect(result.adapterKey).toBe("rules");
});

it("extracts an Arabic color detail from a follow-up", async () => {
  const result = await extractRequirements("بوكيه احمر");
  expect(result.fields.request_type).toBe("bouquet");
  expect(result.fields.color).toBe("red");
  expect(result.missing).toEqual(["delivery_date", "city", "budget"]);
});
