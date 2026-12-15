import { getSetting, setSetting } from "@/lib/ops/store";

export const GROK_SETTING = "xai_api_key";

export type DeskUpdate = {
  id: string;
  title: string;
  body: string;
};

export async function grokKey() {
  return process.env.XAI_API_KEY?.trim() || (await getSetting(GROK_SETTING))?.trim() || "";
}

export async function grokConnected() {
  return Boolean(await grokKey());
}

export async function saveGrokKey(value: string) {
  await setSetting(GROK_SETTING, value.trim());
}

export function parseGrokUpdates(raw: string, allowed: Set<string>): DeskUpdate[] {
  const text = raw.replace(/^```(?:json)?/i, "").replace(/```$/g, "").trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start < 0 || end <= start) return [];
    try {
      parsed = JSON.parse(text.slice(start, end + 1));
    } catch {
      return [];
    }
  }
  const rows = parsed && typeof parsed === "object" && "updates" in parsed ? (parsed as { updates?: unknown }).updates : null;
  if (!Array.isArray(rows)) return [];
  const updates: DeskUpdate[] = [];
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const item = row as { id?: unknown; title?: unknown; body?: unknown };
    const id = typeof item.id === "string" ? item.id.trim() : "";
    const title = typeof item.title === "string" ? item.title.replace(/\s+/g, " ").trim() : "";
    const body = typeof item.body === "string" ? item.body.replace(/\s+/g, " ").trim() : "";
    if (!allowed.has(id) || !title) continue;
    updates.push({ id, title: title.slice(0, 120), body: body.slice(0, 240) });
  }
  return updates.slice(0, 8);
}

export async function askGrokForUpdates(
  messages: Array<{ id: string; from: string; subject: string; snippet: string }>
): Promise<DeskUpdate[] | null> {
  const key = await grokKey();
  if (!key || messages.length === 0) return null;
  const model = process.env.GROK_MODEL?.trim() || "grok-4";
  const response = await fetch("https://api.x.ai/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      temperature: 0,
      messages: [
        {
          role: "system",
          content:
            "You turn FOF Records inbox mail into short desk updates. Reply with JSON only: {\"updates\":[{\"id\":\"\",\"title\":\"\",\"body\":\"\"}]}. Use the given id. Title under 80 characters. Body under 160 characters. Include a message only when a person should do something or know a label fact. Leave out newsletters, receipts, security alerts, and automated mail. Do not invent names, money, or dates.",
        },
        { role: "user", content: JSON.stringify({ messages }) },
      ],
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(20000),
  });
  const data = (await response.json().catch(() => null)) as { choices?: Array<{ message?: { content?: string } }>; error?: { message?: string } } | null;
  if (!response.ok) {
    const message = data?.error?.message || `Grok refused the request (${response.status}).`;
    throw new Error(message.slice(0, 180));
  }
  const content = data?.choices?.[0]?.message?.content || "";
  return parseGrokUpdates(content, new Set(messages.map((item) => item.id)));
}
