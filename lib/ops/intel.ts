import { createHash } from "node:crypto";
import { addDays } from "@/lib/format";
import type { MessageCategory, OpportunityKind, OwnershipRisk } from "@/lib/ops/types";

const INVOICE = /\b(invoice|amount due|payment request|remittance|bill to|receipt)\b/i;
const BOOKING = /\b(booking|book us|book the|gig|venue|tour date|perform at|live show|set time)\b/i;
const DISTRIBUTION = /\b(distribution offer|distributor|distrokid|symphonic|tunecore|unitedmasters|awal)\b/i;
const MARKETING = /\b(playlist pitch(?:ing)?|playlist campaign|promo service|influencer rate|press release service|marketing package|streams overnight)\b/i;
const SPAM = /\b(unsubscribe|crypto airdrop|cryptocurrency airdrop|viagra|online casino|buy followers|guest post|seo services)\b/i;

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

const HIGH_FLAGS: Array<[RegExp, string]> = [
  [/in perpetuity|perpetual/i, "Perpetual term"],
  [/work[\s-]?for[\s-]?hire/i, "Work for hire"],
  [/assign(?:ment)? of (?:the )?(?:copyright|masters?)|(?:all|full) rights|copyright assignment/i, "Rights assignment"],
  [/buyout|buy out/i, "Buyout"],
  [/surrender/i, "Surrender of rights"],
];

const WATCH_FLAGS: Array<[RegExp, string]> = [
  [/\bexclusive\b/i, "Exclusive"],
  [/\b360\b/, "360 deal"],
  [/cross[\s-]?collateral/i, "Cross-collateralization"],
  [/recoupable/i, "Recoupable"],
];

export function fingerprint(parts: string[]) {
  return createHash("sha256").update(parts.join("\n").trim().toLowerCase()).digest("hex").slice(0, 40);
}

export function decodeHeader(value: string) {
  return value.replace(/=\?([^?]+)\?([BQbq])\?([^?]*)\?=/g, (_all, _charset, encoding, text) => {
    try {
      if (String(encoding).toUpperCase() === "B") return Buffer.from(text, "base64").toString("utf8");
      const decoded = String(text)
        .replace(/_/g, " ")
        .replace(/=([0-9A-F]{2})/gi, (_match, hex) => String.fromCharCode(parseInt(hex, 16)));
      return decoded;
    } catch {
      return text;
    }
  });
}

export function parseAddress(raw: string) {
  const value = decodeHeader(raw).trim();
  const wrapped = value.match(/^(.*?)<\s*([^<>\s]+@[^<>\s]+)\s*>$/);
  if (wrapped) {
    const name = wrapped[1].replace(/"/g, "").trim();
    return { name: name || null, email: wrapped[2].toLowerCase() };
  }
  const email = value.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  if (email) return { name: null, email: email[0].toLowerCase() };
  return { name: value || null, email: null };
}

export function extractEmail(text: string) {
  const match = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  return match ? match[0].toLowerCase() : null;
}

export function isRobotAddress(email: string) {
  return /^(no-?reply|mailer-daemon|notifications?|newsletter|do-not-reply)@/i.test(email.trim());
}

export function extractMoneyCents(text: string) {
  const match = text.match(/\$\s*([0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)(?:\.(\d{2}))?/);
  if (!match) return null;
  const dollars = Number(match[1].replace(/,/g, ""));
  const cents = match[2] ? Number(match[2]) : 0;
  if (!Number.isInteger(dollars) || !Number.isInteger(cents) || dollars < 0 || cents > 99) return null;
  const amount = dollars * 100 + cents;
  if (amount <= 0 || amount > 100_000_000) return null;
  return amount;
}

function pad(value: number) {
  return String(value).padStart(2, "0");
}

export function extractDeadline(text: string) {
  const iso = text.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/);
  if (iso) {
    const month = Number(iso[2]);
    const day = Number(iso[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  }
  const named = text.match(
    new RegExp(`\\b(${MONTHS.join("|")})\\s+(\\d{1,2})(?:,)?\\s+(20\\d{2})\\b`, "i")
  );
  if (named) {
    const month = MONTHS.indexOf(named[1].toLowerCase()) + 1;
    const day = Number(named[2]);
    if (month > 0 && day >= 1 && day <= 31) return `${named[3]}-${pad(month)}-${pad(day)}`;
  }
  const slash = text.match(/\b(\d{1,2})\/(\d{1,2})\/(20\d{2})\b/);
  if (slash) {
    const month = Number(slash[1]);
    const day = Number(slash[2]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) return `${slash[3]}-${pad(month)}-${pad(day)}`;
  }
  return null;
}

export function classifyMessage(text: string): MessageCategory {
  if (INVOICE.test(text)) return "invoice";
  if (BOOKING.test(text)) return "booking";
  if (DISTRIBUTION.test(text)) return "distribution";
  if (MARKETING.test(text)) return "marketing";
  if (SPAM.test(text)) return "spam";
  if (/\?|\b(hello|hi|interested|can you|could you|looking for)\b/i.test(text) || text.trim().length > 80) return "inquiry";
  return "other";
}

export function opportunityKind(category: MessageCategory, text: string): OpportunityKind | null {
  if (category === "spam" || category === "invoice" || category === "marketing" || category === "other") return null;
  if (category === "booking") return "booking";
  if (category === "distribution") return "distribution";
  if (/\blicen[sc](?:e|ing)\b/i.test(text)) return "licensing";
  if (/\bpublish(?:ing|er)?\b/i.test(text)) return "publishing";
  if (/\b(partnership|joint venture)\b/i.test(text)) return "partnership";
  return null;
}

export function assessTerms(text: string): { risk: OwnershipRisk; flags: string[] } {
  const high = HIGH_FLAGS.filter(([pattern]) => pattern.test(text)).map(([, label]) => label);
  const watch = WATCH_FLAGS.filter(([pattern]) => pattern.test(text)).map(([, label]) => label);
  if (high.length) return { risk: "high", flags: [...high, ...watch] };
  if (watch.length) return { risk: "watch", flags: watch };
  return { risk: "none", flags: [] };
}

export function dollars(cents: number) {
  return `$${(cents / 100).toFixed(2)}`;
}

export function actionItems(input: { category: MessageCategory; deadline: string | null; amountCents: number | null }) {
  if (input.category === "spam") return [];
  const items: string[] = [];
  if (input.deadline) items.push(`Deadline ${input.deadline}`);
  if (input.amountCents != null) items.push(`Amount ${dollars(input.amountCents)}`);
  if (input.category === "booking") items.push("Confirm the date, fee, and venue before any reply.");
  if (input.category === "distribution") items.push("Review the term and who owns the masters.");
  if (input.category === "invoice") items.push("Review the invoice. Payment stays off until you authorize it.");
  if (input.category === "inquiry") items.push("Decide whether this needs a reply.");
  if (input.category === "marketing") items.push("Compare the offer with the marketing budget.");
  if (input.category === "other") items.push("Read it and decide if it belongs on the desk.");
  return items;
}

export function draftReply(input: { category: MessageCategory; subject: string; fromName: string | null }) {
  if (input.category === "spam") return { subject: "", body: "" };
  const who = input.fromName?.split(/\s+/)[0] || "there";
  const subject = input.subject.toLowerCase().startsWith("re:") ? input.subject : `Re: ${input.subject}`;
  const line =
    input.category === "booking"
      ? "Thanks for the booking inquiry. I will review the date, venue, and terms before I confirm anything."
      : input.category === "distribution"
        ? "Thanks for the distribution note. I will review the terms, ownership, and length before any reply."
        : input.category === "invoice"
          ? "Thanks for sending this over. I will review the amount and the due date. No payment has been made."
          : input.category === "marketing"
            ? "Thanks for the marketing offer. I will review it against the current promo plan."
            : "Thanks for contacting FOF Records. I have your note and will reply after I review it.";
  return {
    subject: subject.slice(0, 300),
    body: `Hi ${who},\n\n${line}\n\n— FOF Records`,
  };
}

export function followUpDay(day: string) {
  return addDays(day, 3);
}

export function clip(value: string, max: number) {
  const clean = value.replace(/\s+/g, " ").trim();
  return clean.length > max ? clean.slice(0, max) : clean;
}

const MARKETING_CATEGORIES = new Set(["ads", "promo", "playlist", "marketing"]);

export function marketingSpend(
  expenses: Array<{ category: string; amount_cents: number; spent_on: string }>,
  subscriptions: Array<{ category: string; amount_cents: number; status: string }>,
  month: string
) {
  const fromExpenses = expenses
    .filter((row) => row.spent_on.startsWith(month) && MARKETING_CATEGORIES.has(row.category))
    .reduce((sum, row) => sum + row.amount_cents, 0);
  const fromSubscriptions = subscriptions
    .filter((row) => row.status === "active" && MARKETING_CATEGORIES.has(row.category))
    .reduce((sum, row) => sum + row.amount_cents, 0);
  return fromExpenses + fromSubscriptions;
}

export function marketingPosition(budget: number | null, spent: number) {
  if (budget == null) return { budget: null, spent, left: null };
  return { budget, spent, left: budget - spent };
}

export function listenerDelta(logs: Array<{ log_date: string; created_at: string; listeners: number }>) {
  const pair = logs
    .slice()
    .sort((a, b) => a.log_date.localeCompare(b.log_date) || a.created_at.localeCompare(b.created_at))
    .slice(-2);
  if (pair.length < 2) return 0;
  return pair[1].listeners - pair[0].listeners;
}
