import { parseAddress } from "@/lib/ops/intel";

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

function configured() {
  return Boolean(
    process.env.GMAIL_CLIENT_ID?.trim() && process.env.GMAIL_CLIENT_SECRET?.trim() && process.env.GMAIL_REFRESH_TOKEN?.trim()
  );
}

export function gmailConfigured() {
  return configured();
}

async function accessToken() {
  const body = new URLSearchParams({
    client_id: process.env.GMAIL_CLIENT_ID?.trim() || "",
    client_secret: process.env.GMAIL_CLIENT_SECRET?.trim() || "",
    refresh_token: process.env.GMAIL_REFRESH_TOKEN?.trim() || "",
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
  if (!configured()) return { connected: false, messages: [] };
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
