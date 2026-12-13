const SOURCE = "JDs, KPIs & Commissions Sales & Operation Teams.docx";

type DraftItem = [key: string, label: string, weight: number, metricKey: string | null];

export type DraftSet = { code: string; name: string; roleCode: string; sourceRef: string; notes: string; items: DraftItem[] };

/**
 * KPI sets transcribed from the management discussion draft. They load as drafts only:
 * no targets are assumed, and nothing is official until an owner approves and activates a version.
 */
export const DRAFT_KPI_SETS: DraftSet[] = [
  {
    code: "sales_executive",
    name: "Sales Executive KPIs",
    roleCode: "sales",
    sourceRef: `${SOURCE} — Sales Executive KPI table`,
    notes: "Management discussion draft. Item targets must be approved before any score counts.",
    items: [
      ["individual_target", "Individual sales target achievement", 35, "individual_target"],
      ["sales_quality", "Sales quality / profitability", 15, null],
      ["new_qualified", "New qualified opportunities", 10, "new_qualified_leads"],
      ["conversion", "Conversion rate", 10, "conversion_rate"],
      ["follow_up", "Follow-up compliance", 10, "followup_compliance"],
      ["crm_accuracy", "CRM data accuracy", 5, "crm_accuracy"],
      ["cross_sell", "Cross-selling / upselling", 5, null],
      ["handover", "Handover quality", 5, "handover_completion"],
      ["customer_satisfaction", "Customer satisfaction", 5, null],
    ],
  },
  {
    code: "sales_team_leader",
    name: "Sales Team Leader KPIs",
    roleCode: "sales_manager",
    sourceRef: `${SOURCE} — Sales Team Leader KPI table`,
    notes: "Management discussion draft. Team-leader commission split (50/50) is not applied by the KPI engine.",
    items: [
      ["team_target", "Team sales target achievement", 30, "team_target"],
      ["personal_target", "Personal sales target achievement", 15, "individual_target"],
      ["quality_profit", "Sales quality / profitability", 15, null],
      ["lead_follow_up", "Lead management & follow-up", 10, "followup_compliance"],
      ["conversion", "Team conversion rate", 10, "conversion_rate"],
      ["crm_accuracy", "CRM accuracy", 5, "crm_accuracy"],
      ["coaching", "Coaching & team development", 5, null],
      ["handover", "Handover quality", 5, "handover_completion"],
      ["customer_satisfaction", "Customer satisfaction", 5, null],
    ],
  },
  {
    code: "operations_shared",
    name: "Operations Team KPIs",
    roleCode: "operations_member",
    sourceRef: `${SOURCE} — Operations shared KPI table`,
    notes: "Management discussion draft. Waste, material cost and productivity need ERP or production data, which is outside the current scope.",
    items: [
      ["on_time", "On-time delivery / execution", 20, null],
      ["quality", "Quality of execution", 20, null],
      ["waste", "Waste control", 15, null],
      ["planning", "Planning accuracy", 10, null],
      ["material_cost", "Material cost control", 10, null],
      ["productivity", "Productivity", 10, null],
      ["documentation", "Documentation & handover", 5, "recorded_handover_completion"],
      ["customer_satisfaction", "Customer satisfaction", 5, null],
      ["problem_response", "Problem response", 5, null],
    ],
  },
];
