import { expect, it, vi } from "vitest";
import { classifyOrderText, extractWithGrok, grokOrderIntakeConfig } from "./grok-order-intake";

const sample = {
  intent: "order_request", department: "Flowers", customer_kind: "", product: "باقة ورد أحمر",
  quantity: "", delivery_date: "", city: "", budget: "500", budget_currency: "EGP", summary: "Red bouquet up to EGP 500.",
};

it("detects explicit order intent in Arabic and English without assuming the customer type", () => {
  expect(classifyOrderText("عايزه بوكيه بكره")).toMatchObject({ intent: "order_request", department: "Flowers", product: "بوكيه" });
  expect(classifyOrderText("I would like to order 3 bouquets for our company")).toMatchObject({
    intent: "order_request", department: "Flowers", quantity: "3", customer_kind: "business",
  });
  expect(classifyOrderText("Where is my order? It was a wedding order.").intent).toBe("support");
  expect(classifyOrderText("Do you sell roses?").intent).toBe("inquiry");
  expect(classifyOrderText("I need a bouquet").customer_kind).toBeUndefined();
  expect(classifyOrderText("Book a wedding for us").department).toBe("Events");
});

it("uses the xAI endpoint, bounds text and rejects unrecognized output fields", async () => {
  const request = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({
    choices: [{ message: { content: JSON.stringify(sample) } }],
  })).mockResolvedValueOnce(Response.json({
    choices: [{ message: { content: JSON.stringify({ ...sample, confirmed: true }) } }],
  }));
  const result = await extractWithGrok(Array.from({ length: 10 }, (_, index) => `${index}`.repeat(1500)), { model: "test-model", key: "test-secret" }, request);
  expect(result).toMatchObject({ department: "Flowers", budget: "500" });
  expect(result).not.toHaveProperty("customer_kind");
  const [url, options] = request.mock.calls[0];
  const body = JSON.parse(String(options?.body));
  expect(url).toBe("https://api.x.ai/v1/chat/completions");
  expect(body.response_format.json_schema.strict).toBe(true);
  expect(body.tools).toBeUndefined();
  expect(JSON.parse(body.messages[1].content).inbound.map((line: string) => line.length)).toEqual(Array(8).fill(1000));
  await expect(extractWithGrok(["مرحبا"], { model: "test-model", key: "test-secret" }, request)).rejects.toThrow();
});

it("requires a real xAI configuration rather than reusing a Groq credential", () => {
  expect(grokOrderIntakeConfig({ WHATSAPP_GROK_ENABLED: "true", GROQ_API_KEY: "not-an-xai-key" }).configured).toBe(false);
  expect(grokOrderIntakeConfig({ XAI_API_KEY: "secret" }).configured).toBe(false);
});
