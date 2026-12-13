/** Independent controls for WhatsApp intake and AI. Live provider access defaults off. */

function flag(name: string, fallback = false) {
  const raw = process.env[name];
  if (raw == null || raw === "") return fallback;
  return raw === "true" || raw === "1";
}

export function whatsappReceiveEnabled() {
  return flag("WHATSAPP_RECEIVE_ENABLED");
}

export function whatsappManualReplyEnabled() {
  return flag("WHATSAPP_ENABLED") && flag("WHATSAPP_MANUAL_REPLY_ENABLED");
}

/**
 * Extraction-only mode: inbound messages are stored and extraction is staged,
 * but nothing creates or changes customers, contacts, leads, tickets or ERP orders,
 * and nothing generates or sends a reply. Optional CRM order drafts are separate.
 */
export function extractionOnlyMode() {
  return flag("EXTRACTION_ONLY_MODE", true);
}

/** Staging extracted fields from inbound text. Independent of ticket creation. */
export function whatsappExtractionEnabled() {
  return flag("WHATSAPP_EXTRACTION_ENABLED", true);
}

export function whatsappOrderIntakeEnabled() {
  return whatsappExtractionEnabled() && flag("WHATSAPP_ORDER_INTAKE_ENABLED");
}

export function whatsappAutoTicketEnabled() {
  return !extractionOnlyMode() && flag("WHATSAPP_AUTO_TICKET_ENABLED");
}

export function aiExtractionEnabled() {
  return !extractionOnlyMode() && flag("AI_EXTRACTION_ENABLED");
}

export function aiTicketPopulationEnabled() {
  return !extractionOnlyMode() && flag("AI_TICKET_POPULATION_ENABLED");
}

export function aiAutoReplyEnabled() {
  return !extractionOnlyMode() && flag("AI_AUTO_REPLY_ENABLED");
}

export function aiCopilotEnabled() {
  return !extractionOnlyMode() && flag("AI_COPILOT_ENABLED");
}

/** AI handling modes (copilot drafting, AI takeover) are unavailable in extraction-only mode. */
export function aiHandlingModesEnabled() {
  return !extractionOnlyMode();
}

export function groqLiveEnabled() {
  return !extractionOnlyMode() && flag("GROQ_ENABLED") && Boolean(process.env.GROQ_API_KEY);
}
