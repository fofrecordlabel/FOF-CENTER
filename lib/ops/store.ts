import { logActivity } from "@/lib/db";
import { ensureOps, opsQuery } from "@/lib/ops/schema";
import { deskParts, jobKey } from "@/lib/ops/time";
import type { GreenJob } from "@/lib/ops/policy";
import type {
  OpsAgent,
  OpsApproval,
  OpsCheck,
  OpsEvent,
  OpsLedger,
  OpsMessage,
  OpsOpportunity,
  OpsReport,
  OpsSite,
  OpsTask,
} from "@/lib/ops/types";
import { insert, uid, type SqlValue } from "@/lib/sql";

const JOBS: Array<{ job: GreenJob; agentId: string; title: string; cadence: "hour" | "day" }> = [
  { job: "email.scan", agentId: "ag_email", title: "Review new mail", cadence: "hour" },
  { job: "music.report", agentId: "ag_music", title: "Music performance report", cadence: "day" },
  { job: "website.check", agentId: "ag_website", title: "Check label websites", cadence: "hour" },
  { job: "finance.report", agentId: "ag_finance", title: "Finance report", cadence: "day" },
  { job: "opportunity.followups", agentId: "ag_opportunity", title: "Review due follow-ups", cadence: "day" },
];

let pending: Promise<void> | null = null;
let failedAt = 0;

export function readyOps() {
  if (pending) return pending;
  if (Date.now() - failedAt < 60_000) return Promise.reject(new Error("ops-down"));
  pending = ensureOps().catch((error) => {
    pending = null;
    failedAt = Date.now();
    throw error;
  });
  return pending;
}

async function rows<T>(statement: string, args: SqlValue[] = []) {
  await readyOps();
  return opsQuery<T>(statement, args);
}

export async function listAgents() {
  return rows<OpsAgent>("SELECT * FROM public.ops_agents ORDER BY name");
}

export async function listTasks() {
  return rows<OpsTask>("SELECT * FROM public.ops_tasks ORDER BY created_at DESC LIMIT 80");
}

export async function getTask(id: string) {
  const found = await rows<OpsTask>("SELECT * FROM public.ops_tasks WHERE id = ?", [id]);
  return found[0] ?? null;
}

export async function listEvents() {
  return rows<OpsEvent>("SELECT * FROM public.ops_events ORDER BY created_at DESC LIMIT 120");
}

export async function listMessages() {
  return rows<OpsMessage>("SELECT * FROM public.ops_messages ORDER BY created_at DESC LIMIT 80");
}

export async function getMessage(id: string) {
  const found = await rows<OpsMessage>("SELECT * FROM public.ops_messages WHERE id = ?", [id]);
  return found[0] ?? null;
}

export async function listApprovals() {
  return rows<OpsApproval>("SELECT * FROM public.ops_approvals ORDER BY created_at DESC LIMIT 80");
}

export async function getApproval(id: string) {
  const found = await rows<OpsApproval>("SELECT * FROM public.ops_approvals WHERE id = ?", [id]);
  return found[0] ?? null;
}

export async function listSites() {
  return rows<OpsSite>("SELECT * FROM public.ops_sites ORDER BY name");
}

export async function listChecks() {
  return rows<OpsCheck>("SELECT * FROM public.ops_checks ORDER BY checked_at DESC LIMIT 40");
}

export async function listLedger() {
  return rows<OpsLedger>("SELECT * FROM public.ops_ledger ORDER BY occurred_on DESC, created_at DESC LIMIT 80");
}

export async function listOpportunities() {
  return rows<OpsOpportunity>(
    "SELECT * FROM public.ops_opportunities ORDER BY CASE WHEN follow_up_on IS NULL THEN 1 ELSE 0 END, follow_up_on ASC, created_at DESC"
  );
}

export async function latestReport(agentId: string, kind: string) {
  const found = await rows<OpsReport>(
    "SELECT * FROM public.ops_reports WHERE agent_id = ? AND kind = ? ORDER BY day DESC LIMIT 1",
    [agentId, kind]
  );
  return found[0] ?? null;
}

export async function getSetting(name: string) {
  const found = await rows<{ value: string }>("SELECT value FROM public.ops_settings WHERE name = ?", [name]);
  return found[0]?.value ?? null;
}

export async function setSetting(name: string, value: string) {
  await rows(
    `INSERT INTO public.ops_settings (name, value) VALUES (?, ?)
     ON CONFLICT (name) DO UPDATE SET value = EXCLUDED.value`,
    [name, value]
  );
}

export async function insertSettingIfMissing(name: string, value: string) {
  await rows(
    `INSERT INTO public.ops_settings (name, value) VALUES (?, ?)
     ON CONFLICT (name) DO NOTHING`,
    [name, value]
  );
  return getSetting(name);
}

export async function decisionFeed(day: string) {
  const [approvals, due, failed] = await Promise.all([
    rows<Pick<OpsApproval, "id" | "title" | "status">>(
      "SELECT id, title, status FROM public.ops_approvals WHERE status IN ('pending', 'blocked') ORDER BY created_at DESC LIMIT 20"
    ),
    rows<Pick<OpsOpportunity, "id" | "title">>(
      `SELECT id, title FROM public.ops_opportunities
       WHERE status IN ('open', 'follow_up') AND follow_up_on IS NOT NULL AND follow_up_on <= ?
       ORDER BY follow_up_on ASC LIMIT 20`,
      [day]
    ),
    rows<Pick<OpsTask, "id" | "title">>(
      "SELECT id, title FROM public.ops_tasks WHERE status = 'failed' AND attempts >= max_attempts ORDER BY finished_at DESC NULLS LAST LIMIT 10"
    ),
  ]);
  return { approvals, due, failed };
}

export async function ensureCurrentJobs(now = new Date()) {
  await readyOps();
  const stamp = new Date().toISOString();
  for (const job of JOBS) {
    await opsQuery(
      `INSERT INTO public.ops_tasks (
        id, agent_id, job, title, detail, lane, status, idempotency_key, attempts, max_attempts, created_at
      ) VALUES (?, ?, ?, ?, NULL, 'green', 'pending', ?, 0, 3, ?)
      ON CONFLICT (idempotency_key) DO NOTHING`,
      [uid(), job.agentId, job.job, job.title, jobKey(job.job, job.cadence, now), stamp]
    );
  }
}

export async function releaseStuck(now = new Date()) {
  const cutoff = new Date(now.getTime() - 20 * 60 * 1000).toISOString();
  const retry = new Date(now.getTime() + 15 * 60 * 1000).toISOString();
  await rows(
    `UPDATE public.ops_tasks
     SET status = CASE WHEN attempts >= max_attempts THEN 'failed' ELSE 'pending' END,
         last_error = 'The run timed out before it finished.',
         next_attempt_at = CASE WHEN attempts >= max_attempts THEN NULL ELSE ? END
     WHERE status = 'running' AND started_at IS NOT NULL AND started_at < ?`,
    [retry, cutoff]
  );
}

export async function claimJobs(now = new Date()) {
  const stamp = now.toISOString();
  return rows<OpsTask>(
    `UPDATE public.ops_tasks AS task
     SET status = 'running', started_at = ?, attempts = task.attempts + 1
     FROM (
       SELECT id FROM public.ops_tasks
       WHERE status IN ('pending', 'failed')
         AND lane = 'green'
         AND job <> 'manual'
         AND attempts < max_attempts
         AND (next_attempt_at IS NULL OR next_attempt_at <= ?)
       ORDER BY created_at ASC
       LIMIT 8
       FOR UPDATE SKIP LOCKED
     ) AS due
     WHERE task.id = due.id
     RETURNING task.*`,
    [stamp, stamp]
  );
}

export async function finishJob(id: string, result: string) {
  const stamp = new Date().toISOString();
  const found = await rows<OpsTask>(
    `UPDATE public.ops_tasks
     SET status = 'completed', finished_at = ?, result = ?, last_error = NULL
     WHERE id = ?
     RETURNING *`,
    [stamp, result.slice(0, 500), id]
  );
  const task = found[0];
  if (task) {
    await opsQuery("UPDATE public.ops_agents SET last_run_at = ?, status = 'idle' WHERE id = ?", [stamp, task.agent_id]);
  }
  return task ?? null;
}

export async function failJob(id: string, error: string, nextAttemptAt: string | null) {
  const stamp = new Date().toISOString();
  const found = await rows<OpsTask>(
    `UPDATE public.ops_tasks
     SET status = 'failed', finished_at = ?, last_error = ?, next_attempt_at = ?
     WHERE id = ?
     RETURNING *`,
    [stamp, error.slice(0, 500), nextAttemptAt, id]
  );
  const task = found[0];
  if (task) {
    await opsQuery("UPDATE public.ops_agents SET last_run_at = ?, status = 'attention' WHERE id = ?", [stamp, task.agent_id]);
  }
  return task ?? null;
}

export async function assignManual(agentId: string, title: string, detail: string | null, key: string) {
  const stamp = new Date().toISOString();
  const id = uid();
  const inserted = await rows<{ id: string }>(
    `INSERT INTO public.ops_tasks (
      id, agent_id, job, title, detail, lane, status, idempotency_key, attempts, max_attempts, created_at
    ) VALUES (?, ?, 'manual', ?, ?, 'green', 'pending', ?, 0, 1, ?)
    ON CONFLICT (idempotency_key) DO NOTHING
    RETURNING id`,
    [id, agentId, title, detail, key, stamp]
  );
  return Boolean(inserted[0]);
}

export async function logEvent(input: {
  agentId?: string | null;
  taskId?: string | null;
  lane: string;
  level: string;
  message: string;
  detail?: string | null;
  sourceKey?: string | null;
}) {
  const sourceKey = input.sourceKey?.trim() || null;
  const args = [
    uid(),
    input.agentId ?? null,
    input.taskId ?? null,
    input.lane,
    input.level,
    input.message.slice(0, 400),
    input.detail ? input.detail.slice(0, 2000) : null,
    sourceKey,
    new Date().toISOString(),
  ];
  if (sourceKey) {
    await rows(
      `INSERT INTO public.ops_events (id, agent_id, task_id, lane, level, message, detail, source_key, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (source_key) DO NOTHING`,
      args
    );
    return;
  }
  await rows(
    `INSERT INTO public.ops_events (id, agent_id, task_id, lane, level, message, detail, source_key, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    args
  );
}

export async function saveMessage(row: {
  source: string;
  externalId: string;
  receivedAt: string | null;
  fromName: string | null;
  fromEmail: string | null;
  subject: string;
  snippet: string | null;
  category: string;
  deadline: string | null;
  amountCents: number | null;
  actionItems: string | null;
  draftSubject: string | null;
  draftBody: string | null;
}) {
  const inserted = await rows<{ id: string }>(
    `INSERT INTO public.ops_messages (
      id, source, external_id, received_at, from_name, from_email, subject, snippet, category, deadline,
      amount_cents, action_items, draft_subject, draft_body, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'filed', ?)
    ON CONFLICT (source, external_id) DO NOTHING
    RETURNING id`,
    [
      uid(),
      row.source,
      row.externalId,
      row.receivedAt,
      row.fromName,
      row.fromEmail,
      row.subject,
      row.snippet,
      row.category,
      row.deadline,
      row.amountCents,
      row.actionItems,
      row.draftSubject,
      row.draftBody,
      new Date().toISOString(),
    ]
  );
  return { id: inserted[0]?.id ?? null, created: Boolean(inserted[0]) };
}

export async function setMessageStatus(id: string, status: string) {
  await rows("UPDATE public.ops_messages SET status = ? WHERE id = ?", [status, id]);
}

export async function setMessageCategory(id: string, category: string) {
  await rows("UPDATE public.ops_messages SET category = ? WHERE id = ?", [category, id]);
}

export async function createApproval(input: {
  agentId: string;
  lane: "yellow" | "red";
  handler: string;
  title: string;
  detail?: string | null;
  payload?: Record<string, unknown> | null;
  sourceKey: string;
}) {
  const status = input.lane === "red" ? "blocked" : "pending";
  const inserted = await rows<{ id: string }>(
    `INSERT INTO public.ops_approvals (
      id, agent_id, lane, handler, title, detail, status, payload, source_key, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (source_key) DO NOTHING
    RETURNING id`,
    [
      uid(),
      input.agentId,
      input.lane,
      input.handler,
      input.title.slice(0, 200),
      input.detail ? input.detail.slice(0, 2000) : null,
      status,
      input.payload ? JSON.stringify(input.payload) : null,
      input.sourceKey,
      new Date().toISOString(),
    ]
  );
  return Boolean(inserted[0]);
}

export async function markApproval(id: string, status: string) {
  await rows("UPDATE public.ops_approvals SET status = ?, decided_at = ? WHERE id = ?", [status, new Date().toISOString(), id]);
}

export async function saveOpportunity(row: {
  kind: string;
  title: string;
  counterparty: string | null;
  terms: string | null;
  ownershipRisk: string;
  riskNote: string | null;
  followUpOn: string | null;
  amountCents: number | null;
  sourceKey: string;
}) {
  const stamp = new Date().toISOString();
  const inserted = await rows<{ id: string }>(
    `INSERT INTO public.ops_opportunities (
      id, kind, title, counterparty, terms, ownership_risk, risk_note, status, follow_up_on, amount_cents, source_key, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?, ?, ?)
    ON CONFLICT (source_key) DO NOTHING
    RETURNING id`,
    [
      uid(),
      row.kind,
      row.title.slice(0, 200),
      row.counterparty,
      row.terms,
      row.ownershipRisk,
      row.riskNote,
      row.followUpOn,
      row.amountCents,
      row.sourceKey,
      stamp,
      stamp,
    ]
  );
  return { id: inserted[0]?.id ?? null, created: Boolean(inserted[0]) };
}

export async function updateOpportunity(
  id: string,
  fields: { status?: string; followUpOn?: string | null; counterparty?: string | null; terms?: string | null }
) {
  if (fields.status && !["open", "follow_up", "declined"].includes(fields.status)) {
    throw new Error("That status is restricted.");
  }
  const current = await rows<OpsOpportunity>("SELECT * FROM public.ops_opportunities WHERE id = ?", [id]);
  const row = current[0];
  if (!row) return null;
  await rows(
    `UPDATE public.ops_opportunities
     SET status = ?, follow_up_on = ?, counterparty = ?, terms = ?, updated_at = ?
     WHERE id = ?`,
    [
      fields.status ?? row.status,
      fields.followUpOn === undefined ? row.follow_up_on : fields.followUpOn,
      fields.counterparty === undefined ? row.counterparty : fields.counterparty,
      fields.terms === undefined ? row.terms : fields.terms,
      new Date().toISOString(),
      id,
    ]
  );
  return row;
}

export async function addSite(id: string, name: string, url: string) {
  await rows(
    `INSERT INTO public.ops_sites (id, name, url, paused, created_at) VALUES (?, ?, ?, 0, ?)`,
    [id, name, url, new Date().toISOString()]
  );
}

export async function setSitePaused(id: string, paused: number) {
  await rows("UPDATE public.ops_sites SET paused = ? WHERE id = ?", [paused ? 1 : 0, id]);
}

export async function saveCheck(row: {
  siteId: string;
  bucket: string;
  ok: number;
  httpStatus: number | null;
  sslDays: number | null;
  latencyMs: number | null;
  detail: string;
}) {
  await rows(
    `INSERT INTO public.ops_checks (id, site_id, bucket, ok, http_status, ssl_days, latency_ms, detail, checked_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (site_id, bucket) DO UPDATE SET
       ok = EXCLUDED.ok,
       http_status = EXCLUDED.http_status,
       ssl_days = EXCLUDED.ssl_days,
       latency_ms = EXCLUDED.latency_ms,
       detail = EXCLUDED.detail,
       checked_at = EXCLUDED.checked_at`,
    [uid(), row.siteId, row.bucket, row.ok, row.httpStatus, row.sslDays, row.latencyMs, row.detail.slice(0, 2000), new Date().toISOString()]
  );
}

export async function saveReport(agentId: string, day: string, kind: string, body: string) {
  await rows(
    `INSERT INTO public.ops_reports (id, agent_id, day, kind, body, created_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT (agent_id, day, kind) DO UPDATE SET body = EXCLUDED.body, created_at = EXCLUDED.created_at`,
    [uid(), agentId, day, kind, body, new Date().toISOString()]
  );
}

export async function saveLedger(row: {
  kind: string;
  occurredOn: string;
  category: string;
  amountCents: number;
  counterparty: string | null;
  notes: string | null;
  sourceKey: string;
  status: string;
}) {
  const inserted = await rows<{ id: string }>(
    `INSERT INTO public.ops_ledger (id, kind, occurred_on, category, amount_cents, counterparty, notes, source_key, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (source_key) DO NOTHING
     RETURNING id`,
    [
      uid(),
      row.kind,
      row.occurredOn,
      row.category,
      row.amountCents,
      row.counterparty,
      row.notes,
      row.sourceKey,
      row.status,
      new Date().toISOString(),
    ]
  );
  return Boolean(inserted[0]);
}

export async function setLedgerStatus(id: string, status: string) {
  await rows("UPDATE public.ops_ledger SET status = ? WHERE id = ? AND kind = 'subscription'", [status, id]);
}

export async function findPersonByEmail(email: string) {
  const found = await rows<{ id: string; name: string; email: string | null }>(
    "SELECT id, name, email FROM people WHERE lower(email) = lower(?) LIMIT 1",
    [email]
  );
  return found[0] ?? null;
}

export async function insertPerson(name: string, email: string, notes: string) {
  const id = uid();
  await readyOps();
  await insert("people", {
    id,
    name,
    role: "other",
    company: null,
    email,
    phone: null,
    ipi: null,
    notes,
    created_at: new Date().toISOString(),
  });
  await logActivity(null, "Operations", `${name} added from the email desk.`);
  return id;
}

export function currentDeskDay(date = new Date()) {
  return deskParts(date).day;
}
