use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub enum ConversationLifecycle {
    Open,
    WaitingCustomer,
    WaitingInternal,
    Resolved,
    Reopened,
    Archived,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub enum ConversationHandlingMode {
    Unassigned,
    AiHandling,
    HumanHandling,
    AiCopilot,
}

pub type OwnershipVersion = i32;
