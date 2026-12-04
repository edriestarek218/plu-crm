use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AdapterAvailability {
    pub enabled: bool,
    pub reason: String,
}

pub fn fake_whatsapp() -> AdapterAvailability {
    AdapterAvailability {
        enabled: false,
        reason: "Live WhatsApp stays disabled until credentials, webhooks and provider acceptance are approved.".to_string(),
    }
}

pub fn fake_groq() -> AdapterAvailability {
    AdapterAvailability {
        enabled: false,
        reason: "Live Groq stays disabled. Rust migration uses deterministic fake AI adapters only.".to_string(),
    }
}
