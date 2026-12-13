import { createHmac } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";
import {
  aiAutoReplyEnabled,
  aiCopilotEnabled,
  aiHandlingModesEnabled,
  extractionOnlyMode,
  groqLiveEnabled,
  whatsappAutoTicketEnabled,
  whatsappExtractionEnabled,
} from "./features";
import { verifySignature, verifySubscription, whatsappManualReplyReady, whatsappReceiveReady } from "./whatsapp";

afterEach(() => vi.unstubAllEnvs());

it("accepts signed inbound messages without outbound credentials", () => {
  vi.stubEnv("WHATSAPP_ENABLED", "false");
  vi.stubEnv("WHATSAPP_RECEIVE_ENABLED", "true");
  vi.stubEnv("WHATSAPP_MANUAL_REPLY_ENABLED", "true");
  vi.stubEnv("WHATSAPP_AUTO_TICKET_ENABLED", "");
  vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "");
  vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "test-number");
  vi.stubEnv("META_APP_SECRET", "test-secret");
  vi.stubEnv("WEBHOOK_VERIFY_TOKEN", "test-verify");

  const body = Buffer.from('{"entry":[]}');
  const signature = `sha256=${createHmac("sha256", "test-secret").update(body).digest("hex")}`;
  expect(whatsappReceiveReady()).toBe(true);
  expect(whatsappAutoTicketEnabled()).toBe(false);
  expect(whatsappManualReplyReady()).toBe(false);
  expect(verifySubscription("subscribe", "test-verify")).toBe(true);
  expect(verifySignature(body, signature)).toBe(true);
  expect(verifySignature(body, "sha256=bad")).toBe(false);
});

it("keeps automatic ticket creation and AI replies off while extraction-only mode is on", () => {
  vi.stubEnv("EXTRACTION_ONLY_MODE", "");
  vi.stubEnv("WHATSAPP_AUTO_TICKET_ENABLED", "true");
  vi.stubEnv("AI_AUTO_REPLY_ENABLED", "true");
  vi.stubEnv("AI_COPILOT_ENABLED", "true");
  vi.stubEnv("GROQ_ENABLED", "true");
  vi.stubEnv("GROQ_API_KEY", "test-key");
  expect(extractionOnlyMode()).toBe(true);
  expect(whatsappExtractionEnabled()).toBe(true);
  expect(whatsappAutoTicketEnabled()).toBe(false);
  expect(aiAutoReplyEnabled()).toBe(false);
  expect(aiCopilotEnabled()).toBe(false);
  expect(aiHandlingModesEnabled()).toBe(false);
  expect(groqLiveEnabled()).toBe(false);
  vi.stubEnv("EXTRACTION_ONLY_MODE", "false");
  expect(whatsappAutoTicketEnabled()).toBe(true);
  vi.stubEnv("WHATSAPP_AUTO_TICKET_ENABLED", "");
  expect(whatsappAutoTicketEnabled()).toBe(false);
});

it("keeps outbound replies disabled when the receive-only server has an access token", () => {
  vi.stubEnv("WHATSAPP_ENABLED", "true");
  vi.stubEnv("WHATSAPP_RECEIVE_ENABLED", "true");
  vi.stubEnv("WHATSAPP_MANUAL_REPLY_ENABLED", "");
  vi.stubEnv("WHATSAPP_ACCESS_TOKEN", "test-token");
  vi.stubEnv("WHATSAPP_PHONE_NUMBER_ID", "test-number");
  vi.stubEnv("META_APP_SECRET", "test-secret");
  vi.stubEnv("WEBHOOK_VERIFY_TOKEN", "test-verify");
  expect(whatsappReceiveReady()).toBe(true);
  expect(whatsappManualReplyReady()).toBe(false);
});
