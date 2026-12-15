import { pullGmail } from "@/lib/ops/gmail";
import { fileGmailUpdates } from "@/lib/ops/mail-updates";
import { ingestMessage } from "@/lib/ops/ingest";
import { isGreenJob } from "@/lib/ops/policy";
import { checkAllSites } from "@/lib/ops/monitor";
import { collectFinance, collectMusic, formatFinanceReport, formatMusicReport } from "@/lib/ops/reports";
import {
  claimJobs,
  currentDeskDay,
  ensureCurrentJobs,
  failJob,
  finishJob,
  listOpportunities,
  logEvent,
  releaseStuck,
  saveReport,
} from "@/lib/ops/store";
import { deskParts, retryAt } from "@/lib/ops/time";

function failureText(error: unknown) {
  const message = error instanceof Error ? error.message : "The task failed.";
  return message.replace(/\s+/g, " ").trim().slice(0, 400) || "The task failed.";
}

async function runJob(job: string) {
  if (job === "email.scan") {
    const pulled = await pullGmail();
    const day = currentDeskDay();
    if (!pulled.connected) {
      await logEvent({
        agentId: "ag_email",
        lane: "green",
        level: "info",
        message: "Gmail is not connected.",
        detail: "Paste messages on the Email desk until the refresh token is stored.",
        sourceKey: `gmail-off:${day}`,
      });
      return "Gmail is not connected. Desk intake is ready.";
    }
    let filed = 0;
    let duplicates = 0;
    for (const message of pulled.messages) {
      const saved = await ingestMessage(message);
      if (saved.created) filed += 1;
      else duplicates += 1;
    }
    const updates = await fileGmailUpdates(pulled);
    const grok = updates.grok ? "Grok wrote the desk lines." : "Desk lines use the subject until a Grok key is saved.";
    return `Filed ${filed}. Skipped ${duplicates} already on file. ${updates.added} updates on the desk. ${grok}`;
  }
  if (job === "music.report") {
    const day = currentDeskDay();
    const body = formatMusicReport(await collectMusic());
    await saveReport("ag_music", day, "performance", body);
    await logEvent({
      agentId: "ag_music",
      lane: "green",
      level: "info",
      message: "Music report saved.",
      detail: body,
      sourceKey: `music-report:${day}`,
    });
    return "Music report saved.";
  }
  if (job === "website.check") return checkAllSites();
  if (job === "finance.report") {
    const day = currentDeskDay();
    const body = formatFinanceReport(await collectFinance(day.slice(0, 7)));
    await saveReport("ag_finance", day, "finance", body);
    await logEvent({
      agentId: "ag_finance",
      lane: "green",
      level: "info",
      message: "Finance report saved.",
      detail: body,
      sourceKey: `finance-report:${day}`,
    });
    return "Finance report saved.";
  }
  if (job === "opportunity.followups") {
    const day = currentDeskDay();
    const due = (await listOpportunities()).filter(
      (item) => item.follow_up_on && item.follow_up_on <= day && (item.status === "open" || item.status === "follow_up")
    );
    for (const item of due) {
      await logEvent({
        agentId: "ag_opportunity",
        lane: "green",
        level: "info",
        message: `Follow up: ${item.title}`,
        detail: [item.counterparty, item.follow_up_on, item.ownership_risk === "none" ? null : item.ownership_risk]
          .filter(Boolean)
          .join(" · "),
        sourceKey: `followup:${item.id}:${day}`,
      });
    }
    return due.length ? `${due.length} follow-ups are due.` : "No follow-ups are due.";
  }
  throw new Error("That job is not on the automatic list.");
}

export async function runCycle(now = new Date()) {
  await releaseStuck(now);
  await ensureCurrentJobs(now);
  const claimed = await claimJobs(now);
  let completed = 0;
  let failed = 0;
  for (const task of claimed) {
    if (!isGreenJob(task.job)) {
      await failJob(task.id, "That job is not allowed to run on its own.", null);
      failed += 1;
      continue;
    }
    try {
      const result = await runJob(task.job);
      await finishJob(task.id, result);
      await logEvent({
        agentId: task.agent_id,
        taskId: task.id,
        lane: "green",
        level: "info",
        message: task.title,
        detail: result,
      });
      completed += 1;
    } catch (error) {
      const message = failureText(error);
      const next = task.attempts >= task.max_attempts ? null : retryAt(task.attempts, now.getTime());
      await failJob(task.id, message, next);
      await logEvent({
        agentId: task.agent_id,
        taskId: task.id,
        lane: "green",
        level: "error",
        message: `${task.title} failed.`,
        detail: next ? `${message} It will retry.` : `${message} Retries are used up.`,
      });
      failed += 1;
    }
  }
  await logEvent({
    agentId: "ag_ops",
    lane: "green",
    level: "info",
    message: `Cycle finished. ${completed} completed, ${failed} failed.`,
    detail: deskParts(now).bucket,
  });
  return { completed, failed, claimed: claimed.length };
}
