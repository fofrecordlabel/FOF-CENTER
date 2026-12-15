import { findLogByLink, writeRow } from "@/lib/db";
import { today } from "@/lib/format";
import { pullGmail, type GmailPull } from "@/lib/ops/gmail";
import { askGrokForUpdates, grokConnected } from "@/lib/ops/grok";
import { isRobotAddress } from "@/lib/ops/intel";
type Mail = GmailPull["messages"][number];

function plainUpdate(message: Mail) {
  const who = message.fromName || message.fromEmail || "Mail";
  return {
    id: message.externalId,
    title: message.subject.slice(0, 120) || "New mail",
    body: `${who}. ${message.text}`.replace(/\s+/g, " ").trim().slice(0, 240),
  };
}

export async function fileGmailUpdates(preset?: GmailPull) {
  const pulled = preset ?? (await pullGmail());
  if (!pulled.connected) return { connected: false, added: 0, grok: await grokConnected(), note: "" };
  const fresh = [];
  for (const message of pulled.messages) {
    const existing = await findLogByLink(`gmail:${message.externalId}`);
    if (!existing) fresh.push(message);
  }
  if (fresh.length === 0) return { connected: true, added: 0, grok: await grokConnected(), note: "" };

  let chosen = fresh.map(plainUpdate);
  let note = "";
  const grok = await grokConnected();
  if (grok) {
    try {
      const drafted = await askGrokForUpdates(
        fresh.map((message) => ({
          id: message.externalId,
          from: [message.fromName, message.fromEmail].filter(Boolean).join(" "),
          subject: message.subject,
          snippet: message.text.slice(0, 500),
        }))
      );
      chosen = drafted ?? [];
    } catch (error) {
      note = error instanceof Error ? error.message : "Grok did not answer.";
      chosen = fresh.filter((message) => !message.fromEmail || !isRobotAddress(message.fromEmail)).map(plainUpdate);
    }
  } else {
    chosen = fresh.filter((message) => !message.fromEmail || !isRobotAddress(message.fromEmail)).map(plainUpdate);
  }

  const day = today();
  const stamp = new Date().toISOString();
  let added = 0;
  for (const update of chosen) {
    const link = `gmail:${update.id}`;
    if (await findLogByLink(link)) continue;
    await writeRow("logs", null, {
      log_date: day,
      kind: "mail",
      title: update.title,
      body: update.body || null,
      link,
      platform: "Gmail",
      artist_id: null,
      status: "done",
      created_at: stamp,
    });
    added += 1;
  }
  return { connected: true, added, grok, note };
}
