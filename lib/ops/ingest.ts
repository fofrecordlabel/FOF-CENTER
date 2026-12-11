import {
  actionItems,
  assessTerms,
  classifyMessage,
  clip,
  dollars,
  draftReply,
  extractDeadline,
  extractEmail,
  extractMoneyCents,
  followUpDay,
  isRobotAddress,
  opportunityKind,
} from "@/lib/ops/intel";
import { createApproval, currentDeskDay, logEvent, saveMessage, saveOpportunity } from "@/lib/ops/store";
import type { InboundMessage, OpportunityKind } from "@/lib/ops/types";

export async function ingestMessage(input: InboundMessage) {
  const subject = clip(input.subject || "(no subject)", 300) || "(no subject)";
  const text = input.text.slice(0, 8000);
  const blob = `${subject}\n${text}`;
  const category = classifyMessage(blob);
  const amount = extractMoneyCents(blob);
  const deadline = extractDeadline(blob);
  const email = (input.fromEmail || extractEmail(blob) || "").toLowerCase() || null;
  const items = actionItems({ category, deadline, amountCents: amount });
  const draft = draftReply({ category, subject, fromName: input.fromName });
  const saved = await saveMessage({
    source: input.source.slice(0, 40),
    externalId: input.externalId.slice(0, 200),
    receivedAt: input.receivedAt,
    fromName: input.fromName ? clip(input.fromName, 160) : null,
    fromEmail: email,
    subject,
    snippet: text.trim() ? text.trim().slice(0, 4000) : null,
    category,
    deadline,
    amountCents: amount,
    actionItems: items.length ? items.join("\n") : null,
    draftSubject: draft.subject || null,
    draftBody: draft.body || null,
  });
  if (!saved.created) {
    await logEvent({
      agentId: "ag_email",
      lane: "green",
      level: "info",
      message: "Duplicate email skipped.",
      detail: subject,
      sourceKey: `dup:${input.source}:${input.externalId}`,
    });
    return { created: false, id: null as string | null };
  }
  await logEvent({
    agentId: "ag_email",
    lane: "green",
    level: "info",
    message: `Filed ${category}: ${subject}`,
    detail: items.join(" · ") || null,
    sourceKey: `filed:${input.source}:${input.externalId}`,
  });
  const kind = opportunityKind(category, blob);
  if (kind) {
    await fileOpportunity({
      kind,
      title: subject,
      counterparty: input.fromName,
      terms: clip(text, 2000),
      amountCents: amount,
      sourceKey: `email:${input.source}:${input.externalId}`,
      followUpOn: followUpDay(currentDeskDay()),
    });
  }
  if (category === "invoice" && amount != null) {
    await createApproval({
      agentId: "ag_finance",
      lane: "yellow",
      handler: "record_invoice",
      title: `Invoice ${dollars(amount)}`,
      detail: subject,
      payload: {
        amount_cents: amount,
        counterparty: input.fromName,
        occurred_on: currentDeskDay(),
        notes: subject,
        source_key: `invoice:${input.source}:${input.externalId}`,
      },
      sourceKey: `invoice:${input.source}:${input.externalId}`,
    });
  }
  if (email && !isRobotAddress(email) && category !== "spam") {
    await createApproval({
      agentId: "ag_email",
      lane: "yellow",
      handler: "save_contact",
      title: `Save ${input.fromName || email}`,
      detail: email,
      payload: {
        name: input.fromName || email.split("@")[0],
        email,
        notes: `From email: ${subject}`,
      },
      sourceKey: `contact:${email}`,
    });
  }
  return { created: true, id: saved.id };
}

export async function fileOpportunity(input: {
  kind: OpportunityKind;
  title: string;
  counterparty: string | null;
  terms: string | null;
  amountCents: number | null;
  sourceKey: string;
  followUpOn: string | null;
}) {
  const risk = assessTerms(`${input.title}\n${input.terms ?? ""}`);
  const amount =
    input.amountCents != null && Number.isInteger(input.amountCents) && input.amountCents > 0 && input.amountCents <= 100_000_000
      ? input.amountCents
      : null;
  const saved = await saveOpportunity({
    kind: input.kind,
    title: clip(input.title, 180) || input.kind,
    counterparty: input.counterparty ? clip(input.counterparty, 160) : null,
    terms: input.terms ? clip(input.terms, 2000) : null,
    ownershipRisk: risk.risk,
    riskNote: risk.flags.length ? risk.flags.join(", ") : null,
    followUpOn: input.followUpOn,
    amountCents: amount,
    sourceKey: input.sourceKey,
  });
  if (saved.created && risk.risk === "high") {
    await createApproval({
      agentId: "ag_opportunity",
      lane: "red",
      handler: "surrender_rights",
      title: `Ownership risk: ${clip(input.title, 140)}`,
      detail: risk.flags.join(", "),
      payload: { source_key: input.sourceKey },
      sourceKey: `risk:${input.sourceKey}`,
    });
    await logEvent({
      agentId: "ag_opportunity",
      lane: "red",
      level: "decision",
      message: "Stopped rights language for a decision.",
      detail: `${input.title}. ${risk.flags.join(", ")}`,
      sourceKey: `risk-log:${input.sourceKey}`,
    });
  }
  return saved;
}
