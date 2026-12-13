use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub struct PublishedEquation {
    pub key: &'static str,
    pub output_field: &'static str,
    pub source: &'static str,
}

pub const PUBLISHED_EQUATIONS: [PublishedEquation; 3] = [
    PublishedEquation {
        key: "EQ-FIN-DUP-001",
        output_field: "duplicate_count",
        source: "Formula engine parity with TypeScript count_where(department, invoice_number)",
    },
    PublishedEquation {
        key: "EQ-FIN-GP-001",
        output_field: "calculated_gp",
        source:
            "Amount - material_packaging_cost - actual_delivery_expense - other_direct_expenses",
    },
    PublishedEquation {
        key: "EQ-FIN-STATUS-001",
        output_field: "exception_status",
        source: "Status precedence over duplicate_count, lead_id and calculated_gp",
    },
];
