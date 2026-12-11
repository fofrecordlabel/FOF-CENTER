import { prettyReminder, reminderMinutes } from "@/lib/checklist";
import { listArtists, listListenerLogs, listLogs, listPostChecks, listTodos } from "@/lib/db";
import { deskMinutes, today } from "@/lib/format";
import { decisionFeed } from "@/lib/ops/store";
import { postAlerts } from "@/lib/posts";

export type DeskAlert = {
  id: string;
  title: string;
  detail: string;
  href: string;
  at?: number;
};

export async function deskAlerts(): Promise<DeskAlert[]> {
  const day = today();
  const [todos, artists, listenerLogs, logs, posted] = await Promise.all([
    listTodos(),
    listArtists(),
    listListenerLogs(),
    listLogs(),
    listPostChecks(day),
  ]);
  const alerts: DeskAlert[] = [...postAlerts(posted.map((row) => row.slot_time))];
  const open = todos.filter((todo) => todo.done === 0 && todo.todo_date <= day);
  const minute = deskMinutes();
  const reminded = open.filter((todo) => {
    const due = reminderMinutes(todo.reminder);
    return todo.todo_date === day && due != null && due <= minute;
  });
  if (reminded.length) {
    alerts.push({
      id: "reminders",
      title: reminded.length === 1 ? `Reminder: ${reminded[0].title}` : `${reminded.length} reminders are due`,
      detail: reminded.map((todo) => `${todo.title}${todo.reminder ? ` · ${prettyReminder(todo.reminder)}` : ""}`).join(" · "),
      href: "/checklist",
    });
  }
  if (open.length) {
    alerts.push({
      id: "checks",
      title: open.length === 1 ? "1 checklist line is open" : `${open.length} checklist lines are open`,
      detail: open.slice(0, 3).map((todo) => todo.title).join(" · "),
      href: "/checklist",
    });
  }
  for (const artist of artists) {
    const logged = listenerLogs.some((log) => log.artist_id === artist.id && log.log_date === day);
    if (!logged) {
      alerts.push({
        id: `listeners-${artist.id}`,
        title: `Log listeners for ${artist.name}`,
        detail: "No number is saved for today.",
        href: "/#listeners",
      });
    }
  }
  for (const post of logs.filter((entry) => entry.status === "planned" && entry.kind === "post" && entry.log_date <= day)) {
    alerts.push({
      id: `post-${post.id}`,
      title: post.log_date < day ? `Overdue post: ${post.title}` : `Post due: ${post.title}`,
      detail: [post.platform, post.artist_name].filter(Boolean).join(" · ") || "Due today",
      href: "/week",
    });
  }
  try {
    const feed = await decisionFeed(day);
    const pending = feed.approvals.filter((item) => item.status === "pending");
    const blocked = feed.approvals.filter((item) => item.status === "blocked");
    if (pending.length) {
      alerts.push({
        id: "ops-approvals",
        title: pending.length === 1 ? "1 operation needs approval" : `${pending.length} operations need approval`,
        detail: pending.slice(0, 3).map((item) => item.title).join(" · "),
        href: "/ops/approvals",
      });
    }
    if (blocked.length) {
      alerts.push({
        id: "ops-restricted",
        title: blocked.length === 1 ? "1 restricted action was stopped" : `${blocked.length} restricted actions were stopped`,
        detail: blocked.slice(0, 3).map((item) => item.title).join(" · "),
        href: "/ops/approvals",
      });
    }
    if (feed.due.length) {
      alerts.push({
        id: "ops-followups",
        title: feed.due.length === 1 ? "1 follow-up is due" : `${feed.due.length} follow-ups are due`,
        detail: feed.due.slice(0, 3).map((item) => item.title).join(" · "),
        href: "/ops/opportunities",
      });
    }
    if (feed.failed.length) {
      alerts.push({
        id: "ops-failed",
        title: feed.failed.length === 1 ? "1 automatic task stopped" : `${feed.failed.length} automatic tasks stopped`,
        detail: feed.failed.slice(0, 3).map((item) => item.title).join(" · "),
        href: "/ops",
      });
    }
  } catch {
    // The operations tables are created on first use. The rest of the desk still opens.
  }
  return alerts;
}
