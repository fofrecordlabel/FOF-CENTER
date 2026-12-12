import { timingSafeEqual } from "node:crypto";

export const LANES = ["green", "yellow", "red"] as const;
export type Lane = (typeof LANES)[number];

export const GREEN_JOBS = [
  "email.scan",
  "music.report",
  "website.check",
  "finance.report",
  "opportunity.followups",
] as const;

export type GreenJob = (typeof GREEN_JOBS)[number];

export const YELLOW_HANDLERS = [
  "approve_draft",
  "record_invoice",
  "save_contact",
  "note_fix",
  "update_opportunity",
] as const;

export const RED_HANDLERS = [
  "sign_contract",
  "transfer_money",
  "delete_record",
  "accept_deal",
  "surrender_rights",
  "change_dns",
  "change_domain",
  "restricted_request",
] as const;

export type YellowHandler = (typeof YELLOW_HANDLERS)[number];
export type RedHandler = (typeof RED_HANDLERS)[number];
export type Handler = YellowHandler | RedHandler;

const YELLOW = new Set<string>(YELLOW_HANDLERS);
const RED = new Set<string>(RED_HANDLERS);
const JOBS = new Set<string>(GREEN_JOBS);

export const ACCEPTED_EVENTS = ["email.received", "opportunity.spotted", "site.ping"] as const;
export const BLOCKED_EVENTS = [
  "email.send",
  "payment.transfer",
  "contract.sign",
  "dns.change",
  "domain.change",
  "record.delete",
  "deal.accept",
] as const;

const ACCEPTED = new Set<string>(ACCEPTED_EVENTS);
const BLOCKED = new Set<string>(BLOCKED_EVENTS);

export function isGreenJob(job: string): job is GreenJob {
  return JOBS.has(job);
}

export function decide(handler: string, approved: boolean): "run" | "hold" | "blocked" {
  if (RED.has(handler)) return "blocked";
  if (YELLOW.has(handler)) return approved ? "run" : "hold";
  return "blocked";
}

export function eventDisposition(type: string): "accept" | "block" | "reject" {
  if (BLOCKED.has(type)) return "block";
  if (ACCEPTED.has(type)) return "accept";
  return "reject";
}

export function handlerLabel(handler: string) {
  switch (handler) {
    case "approve_draft":
      return "Approve and send a draft";
    case "record_invoice":
      return "Record an invoice";
    case "save_contact":
      return "Save a contact";
    case "note_fix":
      return "Note a site fix";
    case "update_opportunity":
      return "Update a follow-up";
    case "sign_contract":
      return "Sign a contract";
    case "transfer_money":
      return "Transfer money";
    case "delete_record":
      return "Delete a record";
    case "accept_deal":
      return "Accept a deal";
    case "surrender_rights":
      return "Surrender music rights";
    case "change_dns":
      return "Change DNS";
    case "change_domain":
      return "Change a domain";
    case "restricted_request":
      return "Restricted request";
    default:
      return "Restricted action";
  }
}

export function laneLabel(lane: string) {
  if (lane === "green") return "Green";
  if (lane === "yellow") return "Yellow";
  if (lane === "red") return "Red";
  return lane;
}

export function bearer(header: string | null) {
  if (!header) return null;
  const match = header.match(/^Bearer\s+(\S+)\s*$/i);
  return match?.[1] ?? null;
}

export function secretMatches(expected: string | undefined, given: string | null) {
  const known = expected?.trim() ?? "";
  if (!known || !given) return false;
  const left = Buffer.from(known);
  const right = Buffer.from(given);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export function isPrivateAddress(address: string) {
  const value = address.trim().toLowerCase();
  if (value === "::1" || value === "0:0:0:0:0:0:0:1") return true;
  if (value.startsWith("fe80:") || value.startsWith("fc") || value.startsWith("fd")) return true;
  if (value.startsWith("::ffff:")) return isPrivateAddress(value.slice("::ffff:".length));
  const parts = value.split(".").map((part) => Number(part));
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  const [a, b] = parts;
  if (a === 10 || a === 127 || a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

export function allowedSiteUrl(input: string | null | undefined) {
  if (!input) return null;
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (!host || host === "localhost" || host.endsWith(".local") || host.endsWith(".internal") || host.endsWith(".localhost")) return null;
  if (host.includes(":") || /^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return null;
  url.username = "";
  url.password = "";
  url.hash = "";
  url.search = "";
  const path = url.pathname.replace(/\/+$/, "");
  return `${url.origin}${path}`;
}
