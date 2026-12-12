import { logActivity } from "@/lib/db";
import { editBook, loadBook, type OpsBook } from "@/lib/ops/book";
import { ensureOps } from "@/lib/ops/schema";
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
import { query } from "@/lib/pg";
import { insert, uid } from "@/lib/sql";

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

async function readBook() {
  await readyOps();
  return loadBook();
}

async function writeBook<T>(change: (book: OpsBook) => T) {
  await readyOps();
  return editBook(change);
}

function newest<T extends { created_at?: string; checked_at?: string; occurred_on?: string }>(rows: T[], key: keyof T) {
  return [...rows].sort((a, b) => String(b[key] ?? "").localeCompare(String(a[key] ?? "")));
}

export async function listAgents() {
  const book = await readBook();
  return [...book.agents].sort((a, b) => a.name.localeCompare(b.name));
}

export async function listTasks() {
  const book = await readBook();
  return newest(book.tasks, "created_at").slice(0, 80);
}

export async function getTask(id: string) {
  const book = await readBook();
  return book.tasks.find((task) => task.id === id) ?? null;
}

export async function listEvents() {
  const book = await readBook();
  return newest(book.events, "created_at").slice(0, 120);
}

export async function listMessages() {
  const book = await readBook();
  return newest(book.messages, "created_at").slice(0, 80);
}

export async function getMessage(id: string) {
  const book = await readBook();
  return book.messages.find((message) => message.id === id) ?? null;
}

export async function listApprovals() {
  const book = await readBook();
  return newest(book.approvals, "created_at").slice(0, 80);
}

export async function getApproval(id: string) {
  const book = await readBook();
  return book.approvals.find((approval) => approval.id === id) ?? null;
}

export async function listSites() {
  const book = await readBook();
  return [...book.sites].sort((a, b) => a.name.localeCompare(b.name));
}

export async function listChecks() {
  const book = await readBook();
  return newest(book.checks, "checked_at").slice(0, 40);
}

export async function listLedger() {
  const book = await readBook();
  return [...book.ledger]
    .sort((a, b) => b.occurred_on.localeCompare(a.occurred_on) || b.created_at.localeCompare(a.created_at))
    .slice(0, 80);
}

export async function listOpportunities() {
  const book = await readBook();
  return [...book.opportunities].sort((a, b) => {
    if (!a.follow_up_on && b.follow_up_on) return 1;
    if (a.follow_up_on && !b.follow_up_on) return -1;
    return (a.follow_up_on ?? "").localeCompare(b.follow_up_on ?? "") || b.created_at.localeCompare(a.created_at);
  });
}

export async function latestReport(agentId: string, kind: string) {
  const book = await readBook();
  return (
    book.reports
      .filter((report) => report.agent_id === agentId && report.kind === kind)
      .sort((a, b) => b.day.localeCompare(a.day))[0] ?? null
  );
}

export async function getSetting(name: string) {
  const book = await readBook();
  return book.settings.find((item) => item.name === name)?.value ?? null;
}

export async function setSetting(name: string, value: string) {
  await writeBook((book) => {
    const current = book.settings.find((item) => item.name === name);
    if (current) current.value = value;
    else book.settings.push({ name, value });
  });
}

export async function insertSettingIfMissing(name: string, value: string) {
  await writeBook((book) => {
    if (!book.settings.some((item) => item.name === name)) book.settings.push({ name, value });
  });
  return getSetting(name);
}

export async function decisionFeed(day: string) {
  const book = await readBook();
  return {
    approvals: book.approvals
      .filter((item) => item.status === "pending" || item.status === "blocked")
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 20)
      .map((item) => ({ id: item.id, title: item.title, status: item.status })),
    due: book.opportunities
      .filter((item) => (item.status === "open" || item.status === "follow_up") && item.follow_up_on && item.follow_up_on <= day)
      .sort((a, b) => (a.follow_up_on ?? "").localeCompare(b.follow_up_on ?? ""))
      .slice(0, 20)
      .map((item) => ({ id: item.id, title: item.title })),
    failed: book.tasks
      .filter((item) => item.status === "failed" && item.attempts >= item.max_attempts)
      .sort((a, b) => (b.finished_at ?? "").localeCompare(a.finished_at ?? ""))
      .slice(0, 10)
      .map((item) => ({ id: item.id, title: item.title })),
  };
}

export async function ensureCurrentJobs(now = new Date()) {
  const stamp = new Date().toISOString();
  await writeBook((book) => {
    for (const job of JOBS) {
      const key = jobKey(job.job, job.cadence, now);
      if (book.tasks.some((task) => task.idempotency_key === key)) continue;
      book.tasks.push({
        id: uid(),
        agent_id: job.agentId,
        job: job.job,
        title: job.title,
        detail: null,
        lane: "green",
        status: "pending",
        idempotency_key: key,
        attempts: 0,
        max_attempts: 3,
        last_error: null,
        result: null,
        next_attempt_at: null,
        started_at: null,
        finished_at: null,
        created_at: stamp,
      });
    }
  });
}

export async function releaseStuck(now = new Date()) {
  const cutoff = new Date(now.getTime() - 20 * 60 * 1000).toISOString();
  const retry = new Date(now.getTime() + 15 * 60 * 1000).toISOString();
  await writeBook((book) => {
    for (const task of book.tasks) {
      if (task.status !== "running" || !task.started_at || task.started_at >= cutoff) continue;
      task.last_error = "The run timed out before it finished.";
      if (task.attempts >= task.max_attempts) {
        task.status = "failed";
        task.next_attempt_at = null;
      } else {
        task.status = "pending";
        task.next_attempt_at = retry;
      }
    }
  });
}

export async function claimJobs(now = new Date()) {
  const stamp = now.toISOString();
  return writeBook((book) => {
    const due = book.tasks
      .filter(
        (task) =>
          (task.status === "pending" || task.status === "failed") &&
          task.lane === "green" &&
          task.job !== "manual" &&
          task.attempts < task.max_attempts &&
          (!task.next_attempt_at || task.next_attempt_at <= stamp)
      )
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .slice(0, 8);
    for (const task of due) {
      task.status = "running";
      task.started_at = stamp;
      task.attempts += 1;
    }
    return due.map((task) => ({ ...task }));
  });
}

function touchAgent(book: OpsBook, agentId: string, stamp: string, status: string) {
  const agent = book.agents.find((item) => item.id === agentId);
  if (!agent) return;
  agent.last_run_at = stamp;
  agent.status = status;
}

export async function finishJob(id: string, result: string) {
  const stamp = new Date().toISOString();
  return writeBook((book) => {
    const task = book.tasks.find((item) => item.id === id);
    if (!task) return null;
    task.status = "completed";
    task.finished_at = stamp;
    task.result = result.slice(0, 500);
    task.last_error = null;
    touchAgent(book, task.agent_id, stamp, "idle");
    return { ...task };
  });
}

export async function failJob(id: string, error: string, nextAttemptAt: string | null) {
  const stamp = new Date().toISOString();
  return writeBook((book) => {
    const task = book.tasks.find((item) => item.id === id);
    if (!task) return null;
    task.status = "failed";
    task.finished_at = stamp;
    task.last_error = error.slice(0, 500);
    task.next_attempt_at = nextAttemptAt;
    touchAgent(book, task.agent_id, stamp, "attention");
    return { ...task };
  });
}

export async function assignManual(agentId: string, title: string, detail: string | null, key: string) {
  const stamp = new Date().toISOString();
  return writeBook((book) => {
    if (book.tasks.some((task) => task.idempotency_key === key)) return false;
    book.tasks.push({
      id: uid(),
      agent_id: agentId,
      job: "manual",
      title,
      detail,
      lane: "green",
      status: "pending",
      idempotency_key: key,
      attempts: 0,
      max_attempts: 1,
      last_error: null,
      result: null,
      next_attempt_at: null,
      started_at: null,
      finished_at: null,
      created_at: stamp,
    });
    return true;
  });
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
  await writeBook((book) => {
    if (sourceKey && book.events.some((event) => event.source_key === sourceKey)) return;
    book.events.push({
      id: uid(),
      agent_id: input.agentId ?? null,
      task_id: input.taskId ?? null,
      lane: input.lane,
      level: input.level,
      message: input.message.slice(0, 400),
      detail: input.detail ? input.detail.slice(0, 2000) : null,
      source_key: sourceKey,
      created_at: new Date().toISOString(),
    });
  });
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
  return writeBook((book) => {
    if (book.messages.some((message) => message.source === row.source && message.external_id === row.externalId)) {
      return { id: null, created: false };
    }
    const id = uid();
    book.messages.push({
      id,
      source: row.source,
      external_id: row.externalId,
      received_at: row.receivedAt,
      from_name: row.fromName,
      from_email: row.fromEmail,
      subject: row.subject,
      snippet: row.snippet,
      category: row.category,
      deadline: row.deadline,
      amount_cents: row.amountCents,
      action_items: row.actionItems,
      draft_subject: row.draftSubject,
      draft_body: row.draftBody,
      status: "filed",
      created_at: new Date().toISOString(),
    });
    return { id, created: true };
  });
}

export async function setMessageStatus(id: string, status: string) {
  await writeBook((book) => {
    const message = book.messages.find((item) => item.id === id);
    if (message) message.status = status;
  });
}

export async function setMessageCategory(id: string, category: string) {
  await writeBook((book) => {
    const message = book.messages.find((item) => item.id === id);
    if (message) message.category = category;
  });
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
  return writeBook((book) => {
    if (book.approvals.some((item) => item.source_key === input.sourceKey)) return false;
    book.approvals.push({
      id: uid(),
      agent_id: input.agentId,
      lane: input.lane,
      handler: input.handler,
      title: input.title.slice(0, 200),
      detail: input.detail ? input.detail.slice(0, 2000) : null,
      status: input.lane === "red" ? "blocked" : "pending",
      payload: input.payload ? JSON.stringify(input.payload) : null,
      source_key: input.sourceKey,
      created_at: new Date().toISOString(),
      decided_at: null,
    });
    return true;
  });
}

export async function markApproval(id: string, status: string) {
  await writeBook((book) => {
    const approval = book.approvals.find((item) => item.id === id);
    if (!approval) return;
    approval.status = status;
    approval.decided_at = new Date().toISOString();
  });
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
  return writeBook((book) => {
    if (book.opportunities.some((item) => item.source_key === row.sourceKey)) return { id: null, created: false };
    const id = uid();
    book.opportunities.push({
      id,
      kind: row.kind,
      title: row.title.slice(0, 200),
      counterparty: row.counterparty,
      terms: row.terms,
      ownership_risk: row.ownershipRisk,
      risk_note: row.riskNote,
      status: "open",
      follow_up_on: row.followUpOn,
      amount_cents: row.amountCents,
      source_key: row.sourceKey,
      created_at: stamp,
      updated_at: stamp,
    });
    return { id, created: true };
  });
}

export async function updateOpportunity(
  id: string,
  fields: { status?: string; followUpOn?: string | null; counterparty?: string | null; terms?: string | null }
) {
  if (fields.status && !["open", "follow_up", "declined"].includes(fields.status)) {
    throw new Error("That status is restricted.");
  }
  return writeBook((book) => {
    const row = book.opportunities.find((item) => item.id === id);
    if (!row) return null;
    if (fields.status) row.status = fields.status;
    if (fields.followUpOn !== undefined) row.follow_up_on = fields.followUpOn;
    if (fields.counterparty !== undefined) row.counterparty = fields.counterparty;
    if (fields.terms !== undefined) row.terms = fields.terms;
    row.updated_at = new Date().toISOString();
    return { ...row };
  });
}

export async function addSite(id: string, name: string, url: string) {
  await writeBook((book) => {
    if (book.sites.some((site) => site.id === id || site.url === url)) return;
    book.sites.push({ id, name, url, paused: 0, created_at: new Date().toISOString() });
  });
}

export async function setSitePaused(id: string, paused: number) {
  await writeBook((book) => {
    const site = book.sites.find((item) => item.id === id);
    if (site) site.paused = paused ? 1 : 0;
  });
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
  await writeBook((book) => {
    const current = book.checks.find((item) => item.site_id === row.siteId && item.bucket === row.bucket);
    const next: OpsCheck = {
      id: current?.id ?? uid(),
      site_id: row.siteId,
      bucket: row.bucket,
      ok: row.ok,
      http_status: row.httpStatus,
      ssl_days: row.sslDays,
      latency_ms: row.latencyMs,
      detail: row.detail.slice(0, 2000),
      checked_at: new Date().toISOString(),
    };
    if (current) Object.assign(current, next);
    else book.checks.push(next);
  });
}

export async function saveReport(agentId: string, day: string, kind: string, body: string) {
  await writeBook((book) => {
    const current = book.reports.find((item) => item.agent_id === agentId && item.day === day && item.kind === kind);
    const next: OpsReport = {
      id: current?.id ?? uid(),
      agent_id: agentId,
      day,
      kind,
      body,
      created_at: new Date().toISOString(),
    };
    if (current) Object.assign(current, next);
    else book.reports.push(next);
  });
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
  return writeBook((book) => {
    if (book.ledger.some((item) => item.source_key === row.sourceKey)) return false;
    book.ledger.push({
      id: uid(),
      kind: row.kind,
      occurred_on: row.occurredOn,
      category: row.category,
      amount_cents: row.amountCents,
      counterparty: row.counterparty,
      notes: row.notes,
      source_key: row.sourceKey,
      status: row.status,
      created_at: new Date().toISOString(),
    });
    return true;
  });
}

export async function setLedgerStatus(id: string, status: string) {
  await writeBook((book) => {
    const row = book.ledger.find((item) => item.id === id && item.kind === "subscription");
    if (row) row.status = status;
  });
}

export async function findPersonByEmail(email: string) {
  await readyOps();
  const found = await query<{ id: string; name: string; email: string | null }>(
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
