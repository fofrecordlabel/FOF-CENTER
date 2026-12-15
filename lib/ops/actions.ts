"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { logActivity } from "@/lib/db";
import { runCycle } from "@/lib/ops/engine";
import { gmailCanSend, sendGmailMessage } from "@/lib/ops/gmail";
import { saveGrokKey as storeGrokKey } from "@/lib/ops/grok";
import { fileGmailUpdates } from "@/lib/ops/mail-updates";
import { fileOpportunity, ingestMessage } from "@/lib/ops/ingest";
import {
  actionItems,
  clip,
  fingerprint,
  followUpDay,
  isRobotAddress,
} from "@/lib/ops/intel";
import { allowedSiteUrl, decide, type Handler } from "@/lib/ops/policy";
import {
  addSite,
  assignManual,
  createApproval,
  currentDeskDay,
  findPersonByEmail,
  finishJob,
  getApproval,
  getMessage,
  getTask,
  insertPerson,
  listAgents,
  logEvent,
  markApproval,
  saveLedger,
  setLedgerStatus,
  setMessageCategory,
  setMessageStatus,
  setSetting,
  setSitePaused,
  updateOpportunity,
} from "@/lib/ops/store";
import { MESSAGE_CATEGORIES, OPPORTUNITY_KINDS, type MessageCategory, type OpportunityKind } from "@/lib/ops/types";
import { day, dollars, oneOf, safePath, str } from "@/lib/parse";
import { uid } from "@/lib/sql";

function fail(path: string, message: string): never {
  const [base, query = ""] = path.split("?");
  const params = new URLSearchParams(query);
  params.set("error", message);
  params.delete("saved");
  redirect(`${base}?${params.toString()}`);
}

function done(path: string): never {
  const [base, query = ""] = path.split("?");
  const params = new URLSearchParams(query);
  params.set("saved", "1");
  revalidatePath("/ops", "layout");
  redirect(`${base}?${params.toString()}`);
}

function readPayload(raw: string | null) {
  if (!raw) return {} as Record<string, unknown>;
  try {
    const value = JSON.parse(raw) as unknown;
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    return value as Record<string, unknown>;
  } catch {
    return {};
  }
}

function text(value: unknown, max: number) {
  if (typeof value !== "string") return null;
  const clean = value.trim();
  return clean ? clean.slice(0, max) : null;
}

function cents(value: unknown) {
  const amount = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(amount) || amount <= 0 || amount > 100_000_000) return null;
  return amount;
}

class Restricted extends Error {}
class Incomplete extends Error {}

async function executeYellow(handler: string, payload: Record<string, unknown>, title: string) {
  if (decide(handler, true) !== "run") throw new Restricted("restricted");
  switch (handler as Handler) {
    case "approve_draft": {
      const id = text(payload.message_id, 80);
      const message = id ? await getMessage(id) : null;
      if (!message?.draft_body) throw new Incomplete("incomplete");
      if (message.status === "sent" || message.status === "sending") throw new Error("This draft was already sent.");
      const to = (message.from_email || "").trim().toLowerCase();
      if (!to || isRobotAddress(to)) throw new Error("This draft has no address that can receive a reply.");
      if (!(await gmailCanSend())) throw new Error("Open the connect link and allow sending.");
      await setMessageStatus(message.id, "sending");
      try {
        await sendGmailMessage({
          to,
          subject: message.draft_subject || message.subject,
          text: message.draft_body,
        });
      } catch (error) {
        await setMessageStatus(message.id, message.status);
        throw error;
      }
      await setMessageStatus(message.id, "sent");
      await logEvent({
        agentId: "ag_email",
        lane: "yellow",
        level: "decision",
        message: "Draft sent.",
        detail: to,
        sourceKey: `sent:${message.id}`,
      });
      await logActivity(null, "Operations", `Draft sent to ${to} for ${message.subject}.`);
      return;
    }
    case "record_invoice": {
      const amount = cents(payload.amount_cents);
      const sourceKey = text(payload.source_key, 200);
      if (!amount || !sourceKey) throw new Incomplete("incomplete");
      const occurred = text(payload.occurred_on, 20);
      const occurredOn = occurred && /^\d{4}-\d{2}-\d{2}$/.test(occurred) ? occurred : currentDeskDay();
      await saveLedger({
        kind: "invoice",
        occurredOn,
        category: "invoice",
        amountCents: amount,
        counterparty: text(payload.counterparty, 160),
        notes: text(payload.notes, 500),
        sourceKey,
        status: "recorded",
      });
      await logActivity(null, "Operations", `Invoice for ${(amount / 100).toFixed(2)} recorded. No payment was made.`);
      return;
    }
    case "save_contact": {
      const email = text(payload.email, 180)?.toLowerCase() ?? null;
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Incomplete("incomplete");
      const existing = await findPersonByEmail(email);
      if (existing) {
        await logEvent({
          agentId: "ag_email",
          lane: "yellow",
          level: "info",
          message: `${existing.name} is already in the directory.`,
          detail: email,
        });
        return;
      }
      const name = text(payload.name, 160) || email.split("@")[0];
      await insertPerson(name, email, text(payload.notes, 500) || "Added from the email desk.");
      return;
    }
    case "note_fix": {
      await logEvent({
        agentId: "ag_website",
        lane: "yellow",
        level: "decision",
        message: "Note accepted.",
        detail: `${title}. No email was sent, and no domain or DNS change was made.`,
      });
      await logActivity(null, "Operations", "A website note was accepted. Domain and DNS settings were left as they are.");
      return;
    }
    case "update_opportunity": {
      const id = text(payload.opportunity_id, 80);
      const status = text(payload.status, 40);
      if (!id) throw new Incomplete("incomplete");
      if (status === "accepted" || status === "executed" || status === "signed") throw new Restricted("restricted");
      const next = status === "declined" ? "declined" : "follow_up";
      await updateOpportunity(id, { status: next });
      await logEvent({
        agentId: "ag_opportunity",
        lane: "yellow",
        level: "decision",
        message: next === "declined" ? "Opportunity marked declined." : "Follow-up kept open.",
        detail: "No email was sent and no deal was accepted.",
      });
      return;
    }
    default:
      throw new Restricted("restricted");
  }
}

export async function runAutomaticWork() {
  try {
    await runCycle();
  } catch (error) {
    console.error(error);
    fail("/ops", "The automatic cycle did not finish.");
  }
  done("/ops");
}

export async function assignOpsTask(formData: FormData) {
  const title = str(formData, "title", 180);
  const detail = str(formData, "detail", 1000);
  const agentId = str(formData, "agent_id", 40);
  const lane = oneOf(str(formData, "lane", 20), ["green", "yellow", "red"], "");
  if (!title || !agentId || !lane) fail("/ops", "A task needs a title, an agent, and a lane.");
  const agents = await listAgents();
  if (!agents.some((agent) => agent.id === agentId)) fail("/ops", "Pick an agent on this desk.");
  const key = fingerprint([agentId, lane, title, currentDeskDay()]);
  if (lane === "green") {
    const created = await assignManual(agentId, title, detail, `manual:${key}`);
    if (!created) fail("/ops", "That task is already on the board today.");
    await logEvent({ agentId, lane: "green", level: "info", message: `Assigned: ${title}`, detail });
    done("/ops");
  }
  if (lane === "yellow") {
    await createApproval({
      agentId,
      lane: "yellow",
      handler: "note_fix",
      title,
      detail,
      payload: { note: detail },
      sourceKey: `assign:${key}`,
    });
    done("/ops/approvals");
  }
  await createApproval({
    agentId,
    lane: "red",
    handler: "restricted_request",
    title,
    detail,
    sourceKey: `assign-red:${key}`,
  });
  await logEvent({
    agentId,
    lane: "red",
    level: "decision",
    message: "A restricted request was filed and stopped.",
    detail: title,
    sourceKey: `assign-red-log:${key}`,
  });
  done("/ops/approvals");
}

export async function completeManualTask(formData: FormData) {
  const id = str(formData, "id", 80);
  const task = id ? await getTask(id) : null;
  if (!task || task.job !== "manual" || task.lane !== "green") fail("/ops", "That task cannot be closed from here.");
  await finishJob(task.id, "Marked done on the desk.");
  await logEvent({ agentId: task.agent_id, taskId: task.id, lane: "green", level: "info", message: `Done: ${task.title}` });
  done("/ops");
}

export async function pasteOpsMessage(formData: FormData) {
  const subject = str(formData, "subject", 300);
  const text = str(formData, "body", 8000);
  if (!subject && !text) fail("/ops/inbox", "Paste a subject or a message.");
  const fromName = str(formData, "from_name", 160);
  const fromEmail = str(formData, "from_email", 180);
  const externalId = fingerprint([fromEmail || "", fromName || "", subject || "", text || ""]);
  await ingestMessage({
    source: "desk",
    externalId,
    receivedAt: new Date().toISOString(),
    fromName,
    fromEmail,
    subject: subject || "(no subject)",
    text: text || "",
  });
  done("/ops/inbox");
}

export async function approveDraft(formData: FormData) {
  const id = str(formData, "id", 80);
  const message = id ? await getMessage(id) : null;
  if (!message?.draft_body) fail("/ops/inbox", "There is no draft to approve.");
  await executeYellow("approve_draft", { message_id: message.id }, message.subject).catch((error) => {
    console.error(error);
    const detail = error instanceof Error ? error.message : "";
    fail("/ops/inbox", detail && detail !== "incomplete" ? detail : "The draft could not be sent.");
  });
  done("/ops/inbox");
}

export async function dismissMessage(formData: FormData) {
  const id = str(formData, "id", 80);
  const message = id ? await getMessage(id) : null;
  if (!message) fail("/ops/inbox", "That message is not on file.");
  await setMessageStatus(message.id, "dismissed");
  await logEvent({ agentId: "ag_email", lane: "green", level: "info", message: `Dismissed: ${message.subject}` });
  done("/ops/inbox");
}

export async function recategorizeMessage(formData: FormData) {
  const id = str(formData, "id", 80);
  const category = oneOf(str(formData, "category", 40), [...MESSAGE_CATEGORIES], "");
  const message = id ? await getMessage(id) : null;
  if (!message || !category) fail("/ops/inbox", "Pick a category on the list.");
  await setMessageCategory(message.id, category);
  const items = actionItems({
    category: category as MessageCategory,
    deadline: message.deadline,
    amountCents: message.amount_cents,
  });
  await logEvent({
    agentId: "ag_email",
    lane: "green",
    level: "info",
    message: `Category set to ${category}.`,
    detail: items.join(" · ") || message.subject,
  });
  done("/ops/inbox");
}

export async function settleApproval(formData: FormData) {
  const id = str(formData, "id", 80);
  const decision = oneOf(str(formData, "decision", 20), ["approve", "deny", "seen"], "");
  const approval = id ? await getApproval(id) : null;
  if (!approval || !decision) fail("/ops/approvals", "That approval is not on file.");
  if (approval.status !== "pending" && approval.status !== "blocked") fail("/ops/approvals", "That item is already decided.");
  const blocked = approval.lane === "red" || decide(approval.handler, true) === "blocked";
  if (blocked) {
    if (decision === "approve") {
      await logEvent({
        agentId: approval.agent_id,
        lane: "red",
        level: "error",
        message: "Blocked a restricted action.",
        detail: approval.title,
      });
      fail("/ops/approvals", "That action stays restricted.");
    }
    await markApproval(approval.id, "seen");
    await logEvent({
      agentId: approval.agent_id,
      lane: "red",
      level: "decision",
      message: "Restricted item left blocked.",
      detail: approval.title,
    });
    done("/ops/approvals");
  }
  if (decision !== "approve") {
    await markApproval(approval.id, "denied");
    await logEvent({
      agentId: approval.agent_id,
      lane: "yellow",
      level: "decision",
      message: "Approval declined.",
      detail: approval.title,
    });
    done("/ops/approvals");
  }
  try {
    await executeYellow(approval.handler, readPayload(approval.payload), approval.title);
  } catch (error) {
    console.error(error);
    if (error instanceof Restricted) {
      await logEvent({
        agentId: approval.agent_id,
        lane: "red",
        level: "error",
        message: "Blocked a restricted action.",
        detail: approval.title,
      });
      fail("/ops/approvals", "That action stays restricted.");
    }
    if (error instanceof Incomplete) {
      await markApproval(approval.id, "denied");
      fail("/ops/approvals", "The proposal was incomplete, so it was closed.");
    }
    fail("/ops/approvals", "Could not save that approval.");
  }
  await markApproval(approval.id, "approved");
  done("/ops/approvals");
}

export async function addOpsSite(formData: FormData) {
  const name = str(formData, "name", 120);
  const url = allowedSiteUrl(str(formData, "url", 300));
  if (!name || !url) fail("/ops/sites", "Enter a name and a public http or https address.");
  try {
    await addSite(uid(), name, url);
  } catch (error) {
    console.error(error);
    fail("/ops/sites", "That site could not be added. It may already be on the list.");
  }
  await logEvent({ agentId: "ag_website", lane: "green", level: "info", message: `Watching ${name}.`, detail: url });
  done("/ops/sites");
}

export async function pauseOpsSite(formData: FormData) {
  const id = str(formData, "id", 80);
  const paused = str(formData, "paused", 2) === "1";
  if (!id) fail("/ops/sites", "That site is not on file.");
  await setSitePaused(id, paused ? 1 : 0);
  done("/ops/sites");
}

export async function saveMarketingCapital(formData: FormData) {
  const amount = dollars(formData, "amount");
  if (!amount) fail("/ops/finance", "Enter a marketing budget.");
  await setSetting("marketing_capital_cents", String(amount));
  await logActivity(null, "Operations", "Marketing capital updated from the finance desk.");
  done("/ops/finance");
}

export async function addLedgerRow(formData: FormData) {
  const kind = oneOf(str(formData, "kind", 40), ["income", "subscription"], "");
  const category = str(formData, "category", 80) || (kind === "subscription" ? "software" : "other");
  const amount = dollars(formData, "amount");
  const occurred = day(formData, "occurred_on") || currentDeskDay();
  if (!kind || !amount) fail("/ops/finance", "Enter a type and an amount.");
  const counterparty = str(formData, "counterparty", 160);
  const created = await saveLedger({
    kind,
    occurredOn: occurred,
    category,
    amountCents: amount,
    counterparty,
    notes: str(formData, "notes", 500),
    sourceKey: `owner:${fingerprint([kind, category, String(amount), counterparty || "", occurred, String(Date.now())])}`,
    status: kind === "subscription" ? "active" : "recorded",
  });
  if (!created) fail("/ops/finance", "That line is already on file.");
  done("/ops/finance");
}

export async function pauseSubscription(formData: FormData) {
  const id = str(formData, "id", 80);
  const status = oneOf(str(formData, "status", 20), ["active", "paused"], "");
  if (!id || !status) fail("/ops/finance", "That subscription is not on file.");
  await setLedgerStatus(id, status);
  done("/ops/finance");
}

export async function addOpportunity(formData: FormData) {
  const title = str(formData, "title", 180);
  const kind = oneOf(str(formData, "kind", 40), [...OPPORTUNITY_KINDS], "") as OpportunityKind | "";
  if (!title || !kind) fail("/ops/opportunities", "A deal needs a title and a type.");
  const terms = str(formData, "terms", 2000);
  const follow = day(formData, "follow_up_on") || followUpDay(currentDeskDay());
  await fileOpportunity({
    kind,
    title,
    counterparty: str(formData, "counterparty", 160),
    terms,
    amountCents: dollars(formData, "amount") || null,
    sourceKey: `owner:${uid()}`,
    followUpOn: follow,
  });
  done("/ops/opportunities");
}

export async function updateOpportunityForm(formData: FormData) {
  const id = str(formData, "id", 80);
  const status = oneOf(str(formData, "status", 40), ["open", "follow_up", "declined"], "");
  if (!id || !status) fail("/ops/opportunities", "That opportunity is not on file.");
  const next = safePath(str(formData, "next"), "/ops/opportunities");
  try {
    const row = await updateOpportunity(id, { status, followUpOn: day(formData, "follow_up_on") });
    if (!row) fail(next, "That opportunity is not on file.");
  } catch (error) {
    console.error(error);
    fail(next, "That change is restricted.");
  }
  await logEvent({
    agentId: "ag_opportunity",
    lane: "yellow",
    level: "decision",
    message: `Opportunity set to ${status}.`,
    detail: "No deal was accepted.",
  });
  done(next);
}

export async function queueFollowUp(formData: FormData) {
  const id = str(formData, "id", 80);
  if (!id) fail("/ops/opportunities", "That opportunity is not on file.");
  await createApproval({
    agentId: "ag_opportunity",
    lane: "yellow",
    handler: "update_opportunity",
    title: "Keep this follow-up open",
    detail: "Approving this updates the opportunity. It does not send email or accept a deal.",
    payload: { opportunity_id: id, status: "follow_up" },
    sourceKey: `follow-approval:${id}:${currentDeskDay()}`,
  });
  done("/ops/approvals");
}

export async function saveGrokKey(formData: FormData) {
  const next = safePath(str(formData, "next"), "/");
  if (formData.get("clear") === "1") {
    await storeGrokKey("");
    revalidatePath("/");
    done(next);
  }
  const key = str(formData, "key", 200);
  if (!key || key.length < 20 || /\s/.test(key)) fail(next, "Paste the full Grok API key.");
  await storeGrokKey(key);
  revalidatePath("/");
  done(next);
}

export async function pullMailUpdates(formData: FormData) {
  const next = safePath(str(formData, "next"), "/");
  let result: Awaited<ReturnType<typeof fileGmailUpdates>>;
  try {
    result = await fileGmailUpdates();
  } catch (error) {
    console.error(error);
    const message = error instanceof Error ? error.message : "The pull failed.";
    fail(next, message.slice(0, 180));
  }
  if (!result.connected) fail(next, "Connect Gmail, then pull updates.");
  await logEvent({
    agentId: "ag_email",
    lane: "green",
    level: "info",
    message: result.added ? `${result.added} updates filed on the desk.` : "No new mail updates.",
    detail: result.note || (result.grok ? "Grok wrote the lines." : "Lines use the subject until a Grok key is saved."),
    sourceKey: `mail-updates:${currentDeskDay()}:${result.added}`,
  });
  revalidatePath("/");
  revalidatePath("/log");
  done(next);
}
