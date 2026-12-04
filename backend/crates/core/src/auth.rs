use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum ActorScope {
    Tenant,
    Department,
    Assigned,
    Technical,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SessionPrincipal {
    pub user_id: Uuid,
    pub session_id: Uuid,
    pub organization_id: Option<Uuid>,
    pub organization_name: Option<String>,
    pub roles: Vec<String>,
    pub grants: Vec<String>,
    pub synthetic: bool,
    pub must_change_password: bool,
}

impl SessionPrincipal {
    pub fn has_grant(&self, resource: &str, action: &str) -> bool {
        let key = format!("{resource}:{action}");
        self.grants.iter().any(|grant| grant == &key)
    }
}
