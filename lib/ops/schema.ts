import { query } from "@/lib/pg";
import type { SqlValue } from "@/lib/sql";

const TABLES = [
  `CREATE TABLE IF NOT EXISTS public.ops_agents (
    id text PRIMARY KEY,
    name text NOT NULL,
    summary text NOT NULL,
    status text NOT NULL DEFAULT 'idle',
    last_run_at text,
    created_at text NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS public.ops_tasks (
    id text PRIMARY KEY,
    agent_id text NOT NULL REFERENCES public.ops_agents (id),
    job text NOT NULL,
    title text NOT NULL,
    detail text,
    lane text NOT NULL,
    status text NOT NULL,
    idempotency_key text NOT NULL UNIQUE,
    attempts integer NOT NULL DEFAULT 0,
    max_attempts integer NOT NULL DEFAULT 3,
    last_error text,
    result text,
    next_attempt_at text,
    started_at text,
    finished_at text,
    created_at text NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS public.ops_events (
    id text PRIMARY KEY,
    agent_id text,
    task_id text,
    lane text NOT NULL,
    level text NOT NULL,
    message text NOT NULL,
    detail text,
    source_key text UNIQUE,
    created_at text NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS public.ops_messages (
    id text PRIMARY KEY,
    source text NOT NULL,
    external_id text NOT NULL,
    received_at text,
    from_name text,
    from_email text,
    subject text NOT NULL,
    snippet text,
    category text NOT NULL,
    deadline text,
    amount_cents integer,
    action_items text,
    draft_subject text,
    draft_body text,
    status text NOT NULL,
    created_at text NOT NULL,
    UNIQUE (source, external_id)
  )`,
  `CREATE TABLE IF NOT EXISTS public.ops_approvals (
    id text PRIMARY KEY,
    agent_id text NOT NULL REFERENCES public.ops_agents (id),
    lane text NOT NULL,
    handler text NOT NULL,
    title text NOT NULL,
    detail text,
    status text NOT NULL,
    payload text,
    source_key text NOT NULL UNIQUE,
    created_at text NOT NULL,
    decided_at text
  )`,
  `CREATE TABLE IF NOT EXISTS public.ops_sites (
    id text PRIMARY KEY,
    name text NOT NULL,
    url text NOT NULL UNIQUE,
    paused integer NOT NULL DEFAULT 0,
    created_at text NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS public.ops_checks (
    id text PRIMARY KEY,
    site_id text NOT NULL REFERENCES public.ops_sites (id),
    bucket text NOT NULL,
    ok integer NOT NULL,
    http_status integer,
    ssl_days integer,
    latency_ms integer,
    detail text,
    checked_at text NOT NULL,
    UNIQUE (site_id, bucket)
  )`,
  `CREATE TABLE IF NOT EXISTS public.ops_ledger (
    id text PRIMARY KEY,
    kind text NOT NULL,
    occurred_on text NOT NULL,
    category text NOT NULL,
    amount_cents integer NOT NULL,
    counterparty text,
    notes text,
    source_key text NOT NULL UNIQUE,
    status text NOT NULL,
    created_at text NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS public.ops_opportunities (
    id text PRIMARY KEY,
    kind text NOT NULL,
    title text NOT NULL,
    counterparty text,
    terms text,
    ownership_risk text NOT NULL,
    risk_note text,
    status text NOT NULL,
    follow_up_on text,
    amount_cents integer,
    source_key text NOT NULL UNIQUE,
    created_at text NOT NULL,
    updated_at text NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS public.ops_reports (
    id text PRIMARY KEY,
    agent_id text NOT NULL REFERENCES public.ops_agents (id),
    day text NOT NULL,
    kind text NOT NULL,
    body text NOT NULL,
    created_at text NOT NULL,
    UNIQUE (agent_id, day, kind)
  )`,
  `CREATE TABLE IF NOT EXISTS public.ops_settings (
    name text PRIMARY KEY,
    value text NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS ops_tasks_status_idx ON public.ops_tasks (status, created_at)`,
  `CREATE INDEX IF NOT EXISTS ops_events_created_idx ON public.ops_events (created_at)`,
  `CREATE INDEX IF NOT EXISTS ops_approvals_status_idx ON public.ops_approvals (status)`,
  `CREATE INDEX IF NOT EXISTS ops_messages_created_idx ON public.ops_messages (created_at)`,
  `CREATE INDEX IF NOT EXISTS ops_opportunities_follow_idx ON public.ops_opportunities (status, follow_up_on)`,
];

const LOCKED = [
  "ops_agents",
  "ops_tasks",
  "ops_events",
  "ops_messages",
  "ops_approvals",
  "ops_sites",
  "ops_checks",
  "ops_ledger",
  "ops_opportunities",
  "ops_reports",
  "ops_settings",
];

const AGENTS = [
  ["ag_ops", "Operations", "Assigns recurring work, keeps the log, and holds anything that needs a decision."],
  ["ag_email", "Email", "Reads inquiries, files them, and prepares drafts."],
  ["ag_music", "Music", "Tracks listeners, ISRC codes, release dates, royalties, and takedowns."],
  ["ag_website", "Websites", "Checks uptime, DNS, certificates, links, and forms."],
  ["ag_finance", "Finance", "Totals income, expenses, subscriptions, and marketing capital."],
  ["ag_opportunity", "Opportunities", "Tracks bookings, licenses, distribution, publishing, and partnerships."],
];

const SITES = [
  ["site_bigdeucefof", "BigDeuceFOF", "https://bigdeucefof.com"],
  ["site_fofrecords", "FOF Records", "https://fofrecords.com"],
];

async function seed(now: string) {
  for (const [id, name, summary] of AGENTS) {
    await query(
      `INSERT INTO public.ops_agents (id, name, summary, status, created_at)
       VALUES (?, ?, ?, 'idle', ?)
       ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, summary = EXCLUDED.summary`,
      [id, name, summary, now]
    );
  }
  for (const [id, name, url] of SITES) {
    try {
      await query(
        `INSERT INTO public.ops_sites (id, name, url, paused, created_at)
         VALUES (?, ?, ?, 0, ?)
         ON CONFLICT (id) DO NOTHING`,
        [id, name, url, now]
      );
    } catch (error) {
      if ((error as { code?: string }).code !== "23505") throw error;
    }
  }
}

async function lockTable(name: string) {
  await query(`ALTER TABLE public.${name} ENABLE ROW LEVEL SECURITY`);
  for (const role of ["anon", "authenticated"]) {
    try {
      await query(`REVOKE ALL ON TABLE public.${name} FROM ${role}`);
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (code !== "42704" && code !== "42501") throw error;
    }
  }
}

export async function ensureOps() {
  for (const statement of TABLES) await query(statement);
  for (const name of LOCKED) await lockTable(name);
  await seed(new Date().toISOString());
}

export async function opsQuery<T>(statement: string, args: SqlValue[] = []) {
  return query<T>(statement, args);
}
