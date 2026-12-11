export const MESSAGE_CATEGORIES = ["inquiry", "booking", "distribution", "invoice", "marketing", "spam", "other"] as const;
export type MessageCategory = (typeof MESSAGE_CATEGORIES)[number];

export const OPPORTUNITY_KINDS = ["booking", "licensing", "distribution", "publishing", "partnership"] as const;
export type OpportunityKind = (typeof OPPORTUNITY_KINDS)[number];

export const OPPORTUNITY_STATUSES = ["open", "follow_up", "declined"] as const;
export type OpportunityStatus = (typeof OPPORTUNITY_STATUSES)[number];

export type OwnershipRisk = "high" | "watch" | "none";

export type InboundMessage = {
  source: string;
  externalId: string;
  receivedAt: string | null;
  fromName: string | null;
  fromEmail: string | null;
  subject: string;
  text: string;
};

export type OpsAgent = {
  id: string;
  name: string;
  summary: string;
  status: string;
  last_run_at: string | null;
  created_at: string;
};

export type OpsTask = {
  id: string;
  agent_id: string;
  job: string;
  title: string;
  detail: string | null;
  lane: string;
  status: string;
  idempotency_key: string;
  attempts: number;
  max_attempts: number;
  last_error: string | null;
  result: string | null;
  next_attempt_at: string | null;
  started_at: string | null;
  finished_at: string | null;
  created_at: string;
};

export type OpsEvent = {
  id: string;
  agent_id: string | null;
  task_id: string | null;
  lane: string;
  level: string;
  message: string;
  detail: string | null;
  source_key: string | null;
  created_at: string;
};

export type OpsMessage = {
  id: string;
  source: string;
  external_id: string;
  received_at: string | null;
  from_name: string | null;
  from_email: string | null;
  subject: string;
  snippet: string | null;
  category: string;
  deadline: string | null;
  amount_cents: number | null;
  action_items: string | null;
  draft_subject: string | null;
  draft_body: string | null;
  status: string;
  created_at: string;
};

export type OpsApproval = {
  id: string;
  agent_id: string;
  lane: string;
  handler: string;
  title: string;
  detail: string | null;
  status: string;
  payload: string | null;
  source_key: string;
  created_at: string;
  decided_at: string | null;
};

export type OpsSite = {
  id: string;
  name: string;
  url: string;
  paused: number;
  created_at: string;
};

export type OpsCheck = {
  id: string;
  site_id: string;
  bucket: string;
  ok: number;
  http_status: number | null;
  ssl_days: number | null;
  latency_ms: number | null;
  detail: string | null;
  checked_at: string;
};

export type OpsLedger = {
  id: string;
  kind: string;
  occurred_on: string;
  category: string;
  amount_cents: number;
  counterparty: string | null;
  notes: string | null;
  source_key: string;
  status: string;
  created_at: string;
};

export type OpsOpportunity = {
  id: string;
  kind: string;
  title: string;
  counterparty: string | null;
  terms: string | null;
  ownership_risk: string;
  risk_note: string | null;
  status: string;
  follow_up_on: string | null;
  amount_cents: number | null;
  source_key: string;
  created_at: string;
  updated_at: string;
};

export type OpsReport = {
  id: string;
  agent_id: string;
  day: string;
  kind: string;
  body: string;
  created_at: string;
};
