import { fileOpportunity, ingestMessage } from "@/lib/ops/ingest";
import { checkAllSites } from "@/lib/ops/monitor";
import { N8N_SETTING, matchesHostSecret } from "@/lib/ops/host-secrets";
import { bearer, eventDisposition } from "@/lib/ops/policy";
import { createApproval, listSites, logEvent } from "@/lib/ops/store";
import { deskParts } from "@/lib/ops/time";
import { followUpDay } from "@/lib/ops/intel";
import { OPPORTUNITY_KINDS, type OpportunityKind } from "@/lib/ops/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function handlerFor(type: string) {
  if (type === "payment.transfer") return "transfer_money";
  if (type === "contract.sign") return "sign_contract";
  if (type === "record.delete") return "delete_record";
  if (type === "deal.accept") return "accept_deal";
  if (type === "dns.change") return "change_dns";
  if (type === "domain.change") return "change_domain";
  if (type === "email.send") return "restricted_request";
  return "restricted_request";
}

export async function POST(request: Request) {
  let given: string | null;
  try {
    given = bearer(request.headers.get("authorization"));
    if (!(await matchesHostSecret(process.env.N8N_WEBHOOK_SECRET, N8N_SETTING, given))) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }
  } catch (error) {
    console.error(error);
    const message = error instanceof Error ? error.message : "Unauthorized";
    return Response.json({ error: message.replace(/postgres(?:ql)?:\/\/\S+/gi, "postgres://redacted").slice(0, 180) }, { status: 500 });
  }
  const raw = await request.text();
  if (raw.length > 100_000) return Response.json({ error: "Payload is too large." }, { status: 413 });
  let body: Record<string, unknown>;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("bad");
    body = parsed as Record<string, unknown>;
  } catch {
    return Response.json({ error: "JSON body required." }, { status: 400 });
  }
  const type = typeof body.type === "string" ? body.type : "";
  const disposition = eventDisposition(type);
  const stamp = deskParts();
  if (disposition === "reject") return Response.json({ error: "Unknown event." }, { status: 400 });
  if (disposition === "block") {
    const key = typeof body.idempotency_key === "string" && body.idempotency_key.trim() ? body.idempotency_key.trim().slice(0, 120) : "none";
    await createApproval({
      agentId: "ag_ops",
      lane: "red",
      handler: handlerFor(type),
      title: `Blocked ${type}`,
      detail: "The event was recorded and not run.",
      sourceKey: `blocked-event:${type}:${key}:${stamp.bucket}`,
    });
    await logEvent({
      agentId: "ag_ops",
      lane: "red",
      level: "error",
      message: `Blocked ${type}.`,
      detail: "No send, payment, signature, delete, or DNS change was made.",
      sourceKey: `blocked-log:${type}:${key}:${stamp.bucket}`,
    });
    return Response.json({ ok: true, blocked: true });
  }
  const key = typeof body.idempotency_key === "string" ? body.idempotency_key.trim().slice(0, 200) : "";
  if (!key) return Response.json({ error: "idempotency_key is required." }, { status: 400 });
  if (type === "email.received") {
    const subject = typeof body.subject === "string" ? body.subject : "";
    const text = typeof body.text === "string" ? body.text : "";
    if (!subject && !text) return Response.json({ error: "subject or text is required." }, { status: 400 });
    const saved = await ingestMessage({
      source: "n8n",
      externalId: key,
      receivedAt: typeof body.received_at === "string" ? body.received_at : new Date().toISOString(),
      fromName: typeof body.from_name === "string" ? body.from_name : null,
      fromEmail: typeof body.from_email === "string" ? body.from_email : null,
      subject: subject || "(no subject)",
      text,
    });
    return Response.json({ ok: true, created: saved.created });
  }
  if (type === "opportunity.spotted") {
    const kind = typeof body.kind === "string" && (OPPORTUNITY_KINDS as readonly string[]).includes(body.kind) ? body.kind : "";
    const title = typeof body.title === "string" ? body.title.trim() : "";
    if (!kind || !title) return Response.json({ error: "title and kind are required." }, { status: 400 });
    const amount = typeof body.amount_cents === "number" && Number.isInteger(body.amount_cents) ? body.amount_cents : null;
    const follow = typeof body.follow_up_on === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.follow_up_on) ? body.follow_up_on : followUpDay(stamp.day);
    const saved = await fileOpportunity({
      kind: kind as OpportunityKind,
      title,
      counterparty: typeof body.counterparty === "string" ? body.counterparty : null,
      terms: typeof body.terms === "string" ? body.terms : null,
      amountCents: amount,
      sourceKey: `n8n:${key}`,
      followUpOn: follow,
    });
    return Response.json({ ok: true, created: saved.created });
  }
  const sites = await listSites();
  const siteId = typeof body.site_id === "string" ? body.site_id : "";
  const url = typeof body.url === "string" ? body.url : "";
  const known = sites.some((site) => site.id === siteId || site.url === url);
  if (!known) return Response.json({ error: "Unknown site." }, { status: 404 });
  const summary = await checkAllSites();
  return Response.json({ ok: true, summary });
}
