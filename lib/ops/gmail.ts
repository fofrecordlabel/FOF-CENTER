import { randomBytes, timingSafeEqual } from "node:crypto";
import { parseAddress } from "@/lib/ops/intel";
import { getSetting, setSetting } from "@/lib/ops/store";

export const GMAIL_REDIRECT_URI = "https://fofrecordssystem.netlify.app/api/ops/gmail/callback";
const SETTING_ID = "gmail_client_id";
const SETTING_SECRET = "gmail_client_secret";
const SETTING_REFRESH = "gmail_refresh_token";
const SETTING_SCOPE = "gmail_scope";
const SETTING_STATE = "gmail_oauth_state";
const STATE_MS = 20 * 60 * 1000;
const GMAIL_SCOPES = "https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.send";

export type GmailPull = {
  connected: boolean;
  messages: Array<{
    source: "gmail";
    externalId: string;
    receivedAt: string | null;
    fromName: string | null;
    fromEmail: string | null;
    subject: string;
    text: string;
  }>;
};

function envValue(name: string) {
  return process.env[name]?.trim() || "";
}

export async function gmailCredentials() {
  const [storedId, storedSecret, storedRefresh] = await Promise.all([
    getSetting(SETTING_ID),
    getSetting(SETTING_SECRET),
    getSetting(SETTING_REFRESH),
  ]);
  return {
    clientId: envValue("GMAIL_CLIENT_ID") || storedId?.trim() || "",
    clientSecret: envValue("GMAIL_CLIENT_SECRET") || storedSecret?.trim() || "",
    refreshToken: envValue("GMAIL_REFRESH_TOKEN") || storedRefresh?.trim() || "",
  };
}

export async function gmailConnected() {
  const creds = await gmailCredentials();
  return Boolean(creds.clientId && creds.clientSecret && creds.refreshToken);
}

export async function gmailClientReady() {
  const creds = await gmailCredentials();
  return Boolean(creds.clientId && creds.clientSecret);
}

export async function gmailCanSend() {
  if (!(await gmailConnected())) return false;
  const scope = (await getSetting(SETTING_SCOPE))?.trim() || "";
  return scope.includes("https://www.googleapis.com/auth/gmail.send");
}

export function gmailConsentUrl(clientId: string, state: string) {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", GMAIL_REDIRECT_URI);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", GMAIL_SCOPES);
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("include_granted_scopes", "false");
  url.searchParams.set("state", state);
  url.searchParams.set("login_hint", "fofrecordlabel@gmail.com");
  return url.toString();
}

export async function beginGmailConnect() {
  const creds = await gmailCredentials();
  if (!creds.clientId || !creds.clientSecret) return null;
  const state = randomBytes(24).toString("hex");
  await setSetting(SETTING_STATE, `${state}.${Date.now()}`);
  return gmailConsentUrl(creds.clientId, state);
}

function sameText(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function finishGmailConnect(code: string, state: string) {
  const stored = (await getSetting(SETTING_STATE))?.trim() || "";
  const [savedState, savedAt] = stored.split(".");
  const age = Date.now() - Number(savedAt);
  if (!savedState || !Number.isFinite(age) || age < 0 || age > STATE_MS || !sameText(savedState, state)) {
    throw new Error("This Gmail link expired. Open the connect link again.");
  }
  const creds = await gmailCredentials();
  if (!creds.clientId || !creds.clientSecret) throw new Error("The Gmail client is not stored yet.");
  const body = new URLSearchParams({
    client_id: creds.clientId,
    client_secret: creds.clientSecret,
    code,
    grant_type: "authorization_code",
    redirect_uri: GMAIL_REDIRECT_URI,
  });
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  const data = (await response.json().catch(() => null)) as { refresh_token?: string; scope?: string; error?: string } | null;
  if (!response.ok || !data?.refresh_token) {
    throw new Error(data?.error || "Google did not return a refresh token.");
  }
  const scope = (data.scope || "").slice(0, 500);
  await setSetting(SETTING_REFRESH, data.refresh_token);
  await setSetting(SETTING_SCOPE, scope);
  await setSetting(SETTING_STATE, "");
  return scope.includes("https://www.googleapis.com/auth/gmail.send");
}

async function accessToken() {
  const creds = await gmailCredentials();
  const body = new URLSearchParams({
    client_id: creds.clientId,
    client_secret: creds.clientSecret,
    refresh_token: creds.refreshToken,
    grant_type: "refresh_token",
  });
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  const data = (await response.json().catch(() => null)) as { access_token?: string; error?: string } | null;
  if (!response.ok || !data?.access_token) {
    throw new Error(data?.error || `Gmail authorization failed (${response.status}).`);
  }
  return data.access_token;
}

type GmailList = { messages?: Array<{ id: string }> };
type GmailMessage = {
  id: string;
  snippet?: string;
  internalDate?: string;
  payload?: { headers?: Array<{ name: string; value: string }> };
};

function header(message: GmailMessage, name: string) {
  return message.payload?.headers?.find((item) => item.name.toLowerCase() === name.toLowerCase())?.value ?? "";
}

export async function pullGmail(): Promise<GmailPull> {
  if (!(await gmailConnected())) return { connected: false, messages: [] };
  const token = await accessToken();
  const listResponse = await fetch(
    "https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=15&q=" + encodeURIComponent("newer_than:7d in:inbox"),
    {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    }
  );
  if (listResponse.status === 401 || listResponse.status === 403) {
    throw new Error("Gmail refused the read request. Check the readonly scope and refresh token.");
  }
  if (!listResponse.ok) throw new Error(`Gmail list failed (${listResponse.status}).`);
  const list = (await listResponse.json()) as GmailList;
  const messages = [];
  for (const item of list.messages ?? []) {
    const response = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(item.id)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`,
      {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      }
    );
    if (!response.ok) continue;
    const message = (await response.json()) as GmailMessage;
    const from = parseAddress(header(message, "From"));
    const subject = header(message, "Subject").replace(/\s+/g, " ").trim() || "(no subject)";
    messages.push({
      source: "gmail" as const,
      externalId: message.id,
      receivedAt: message.internalDate ? new Date(Number(message.internalDate)).toISOString() : null,
      fromName: from.name,
      fromEmail: from.email,
      subject: subject.slice(0, 300),
      text: (message.snippet || "").slice(0, 4000),
    });
  }
  return { connected: true, messages };
}

function headerLine(value: string) {
  return value.replace(/[\r\n]+/g, " ").trim();
}

export async function sendGmailMessage(input: { to: string; subject: string; text: string }) {
  const to = headerLine(input.to);
  const subject = headerLine(input.subject).slice(0, 300) || "(no subject)";
  const text = input.text.replace(/\r\n/g, "\n").slice(0, 8000);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) throw new Error("That address cannot be used.");
  if (!(await gmailCanSend())) {
    throw new Error("Open the connect link and allow sending. The current approval is read-only.");
  }
  const token = await accessToken();
  const mime = [
    `To: ${to}`,
    `Subject: ${subject}`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=utf-8",
    "",
    text,
  ].join("\r\n");
  const response = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ raw: Buffer.from(mime).toString("base64url") }),
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  if (response.status === 401 || response.status === 403) {
    throw new Error("Gmail refused the send. Open the connect link and allow sending.");
  }
  if (!response.ok) throw new Error(`Gmail send failed (${response.status}).`);
}
