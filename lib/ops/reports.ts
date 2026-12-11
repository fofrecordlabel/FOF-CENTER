import { listArtists, listExpenses, listListenerLogs, listReleaseViews, listRoyaltyViews, listTakedowns, listTrackViews } from "@/lib/db";
import { compact, money } from "@/lib/format";
import { listenerDelta, marketingPosition, marketingSpend } from "@/lib/ops/intel";
import { getSetting, listLedger } from "@/lib/ops/store";
import { balance } from "@/lib/smmfollows";

export async function collectMusic() {
  const [artists, logs, tracks, releases, royalties, takedowns] = await Promise.all([
    listArtists(),
    listListenerLogs(),
    listTrackViews(),
    listReleaseViews(),
    listRoyaltyViews(),
    listTakedowns(),
  ]);
  const listeners = artists.reduce((sum, artist) => sum + (artist.monthly_listeners ?? 0), 0);
  const missingIsrc = tracks.filter((track) => !track.isrc).map((track) => `${track.artist_name} — ${track.title}`);
  const withIsrc = tracks.filter((track) => track.isrc).length;
  const missingDate = releases
    .filter((release) => !release.original_release_date && ["released", "scheduled", "delivered"].includes(release.status))
    .map((release) => `${release.artist_name} — ${release.title}`);
  const down = takedowns.filter((row) => !row.restored_at);
  const royaltyCents = royalties.reduce((sum, row) => sum + row.gross_cents, 0);
  const bySource = new Map<string, number>();
  for (const row of royalties) bySource.set(row.source, (bySource.get(row.source) ?? 0) + row.gross_cents);
  return {
    listeners,
    move: listenerDelta(logs),
    withIsrc,
    missingIsrc,
    missingDate,
    down: down.length,
    royaltyCents,
    sources: [...bySource.entries()],
    releases: releases.length,
    tracks: tracks.length,
  };
}

export function formatMusicReport(report: Awaited<ReturnType<typeof collectMusic>>) {
  const move = report.move > 0 ? `up ${compact(report.move)}` : report.move < 0 ? `down ${compact(Math.abs(report.move))}` : "flat";
  const lines = [
    `Listeners on file: ${compact(report.listeners)} (${move} from the prior log).`,
    `Catalog: ${report.releases} releases, ${report.tracks} tracks, ${report.withIsrc} with an ISRC.`,
    report.missingIsrc.length ? `Missing ISRC: ${report.missingIsrc.slice(0, 8).join("; ")}.` : "Every track on file has an ISRC.",
    report.missingDate.length
      ? `Missing original release date: ${report.missingDate.slice(0, 8).join("; ")}.`
      : "Released, scheduled, and delivered records have an original date.",
    `Royalty gross on file: ${money(report.royaltyCents)}.`,
    report.sources.length ? `By source: ${report.sources.map(([source, cents]) => `${source} ${money(cents)}`).join(", ")}.` : "No royalty lines are on file yet.",
    report.down ? `${report.down} takedown${report.down === 1 ? "" : "s"} still down.` : "No open takedowns.",
    "Playlist adds are not in the connected feed. Listener counts come from the logs and the Soundcharts sync already on the desk.",
  ];
  return lines.join("\n");
}

async function panelBalance() {
  if (!process.env.SMMFOLLOWS_API_KEY?.trim()) return null;
  try {
    const account = await Promise.race([
      balance(),
      new Promise<never>((_resolve, reject) => setTimeout(() => reject(new Error("timeout")), 8000)),
    ]);
    return `${account.currency} ${account.balance}`;
  } catch {
    return null;
  }
}

export async function collectFinance(month: string) {
  const [expenses, royalties, ledger, capital, panel] = await Promise.all([
    listExpenses(),
    listRoyaltyViews(),
    listLedger(),
    getSetting("marketing_capital_cents"),
    panelBalance(),
  ]);
  const monthExpenses = expenses.filter((row) => row.spent_on.startsWith(month));
  const spent = monthExpenses.reduce((sum, row) => sum + row.amount_cents, 0);
  const royaltyCents = royalties.reduce((sum, row) => sum + row.gross_cents, 0);
  const income = ledger.filter((row) => row.kind === "income" && row.occurred_on.startsWith(month));
  const incomeCents = income.reduce((sum, row) => sum + row.amount_cents, 0);
  const invoiceCents = ledger.filter((row) => row.kind === "invoice").reduce((sum, row) => sum + row.amount_cents, 0);
  const subscriptions = ledger.filter((row) => row.kind === "subscription");
  const activeSubs = subscriptions.filter((row) => row.status === "active");
  const budget = capital != null && Number.isFinite(Number(capital)) ? Number(capital) : null;
  const marketing = marketingSpend(expenses, subscriptions, month);
  return {
    month,
    spent,
    royaltyCents,
    incomeCents,
    invoiceCents,
    activeSubs,
    subscriptions,
    marketing: marketingPosition(budget, marketing),
    panel,
    income,
    monthExpenses,
  };
}

export function formatFinanceReport(report: Awaited<ReturnType<typeof collectFinance>>) {
  const capital =
    report.marketing.budget == null
      ? "Marketing capital is not set."
      : `Marketing capital ${money(report.marketing.budget)}, spent ${money(report.marketing.spent)}, left ${money(report.marketing.left)}.`;
  const subs = report.activeSubs.length
    ? report.activeSubs.map((row) => `${row.counterparty || row.category} ${money(row.amount_cents)}`).join(", ")
    : "No active subscriptions.";
  return [
    `Month ${report.month}.`,
    `Expenses on the spend desk: ${money(report.spent)}.`,
    `Royalty gross on file: ${money(report.royaltyCents)}.`,
    `Other income recorded this month: ${money(report.incomeCents)}.`,
    `Invoices approved onto this desk: ${money(report.invoiceCents)}. Nothing here has been paid.`,
    `Subscriptions: ${subs}`,
    capital,
    report.panel ? `SMMFollows balance: ${report.panel}.` : "SMMFollows balance was not read.",
    "Payments, transfers, and deal acceptance stay off this desk.",
  ].join("\n");
}
