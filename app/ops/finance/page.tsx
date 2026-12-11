import Link from "next/link";
import { addLedgerRow, pauseSubscription, saveMarketingCapital } from "@/lib/ops/actions";
import { collectFinance, formatFinanceReport } from "@/lib/ops/reports";
import { currentDeskDay, latestReport } from "@/lib/ops/store";
import { Banner, PageHeader } from "@/components/ui";
import { dollarsInput, money, prettyDate } from "@/lib/format";

export const metadata = { title: "Finance" };

export default async function FinanceOpsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const day = currentDeskDay();
  const [report, saved] = await Promise.all([collectFinance(day.slice(0, 7)), latestReport("ag_finance", "finance")]);
  return (
    <>
      <PageHeader
        kicker="Finance"
        title="Money"
        lede="Income, expenses, subscriptions, and marketing capital. Payments stay off this desk."
      >
        <Link className="btn" href="/spend">
          Spending
        </Link>
        <Link className="btn" href="/catalog">
          Royalties
        </Link>
      </PageHeader>
      <Banner message={error} />
      <section className="glance" aria-label="Finance at a glance">
        <div className="glance-card">
          <b>{money(report.spent)}</b>
          <span>Expenses this month</span>
        </div>
        <div className="glance-card">
          <b>{money(report.royaltyCents)}</b>
          <span>Royalty gross</span>
        </div>
        <div className="glance-card">
          <b>{money(report.incomeCents)}</b>
          <span>Other income</span>
        </div>
        <div className={`glance-card ${report.marketing.left != null && report.marketing.left < 0 ? "hot" : ""}`}>
          <b>{report.marketing.left == null ? "—" : money(report.marketing.left)}</b>
          <span>Marketing left</span>
        </div>
      </section>
      <section className="section card">
        <div className="section-head">
          <h2>Report</h2>
          {saved ? <span className="meta">Saved {prettyDate(saved.day)}</span> : null}
        </div>
        <pre className="ops-draft">{formatFinanceReport(report)}</pre>
      </section>
      <section className="section card stack">
        <h2>Marketing capital</h2>
        <p className="meta">This is the budget for ads, promo, playlist spend, and marketing subscriptions. Setting it does not move money.</p>
        <form action={saveMarketingCapital} className="form-grid">
          <label className="field">
            <span>Budget</span>
            <input name="amount" inputMode="decimal" placeholder="2500" defaultValue={report.marketing.budget == null ? "" : dollarsInput(report.marketing.budget)} />
          </label>
          <div className="actions">
            <button className="btn primary" type="submit">
              Save budget
            </button>
          </div>
        </form>
      </section>
      <section className="section card stack">
        <h2>Record income or a subscription</h2>
        <form action={addLedgerRow} className="form-grid">
          <label className="field">
            <span>Type</span>
            <select name="kind" defaultValue="income">
              <option value="income">Income</option>
              <option value="subscription">Subscription</option>
            </select>
          </label>
          <label className="field">
            <span>Amount</span>
            <input name="amount" inputMode="decimal" required placeholder="150" />
          </label>
          <label className="field">
            <span>Category</span>
            <input name="category" placeholder="marketing, software, show" />
          </label>
          <label className="field">
            <span>Who</span>
            <input name="counterparty" placeholder="Name" />
          </label>
          <label className="field">
            <span>Date</span>
            <input name="occurred_on" type="date" defaultValue={day} />
          </label>
          <label className="field">
            <span>Note</span>
            <input name="notes" />
          </label>
          <div className="actions wide">
            <button className="btn primary" type="submit">
              Record
            </button>
          </div>
        </form>
      </section>
      <section className="section">
        <h2>Subscriptions</h2>
        {report.subscriptions.length === 0 ? <p className="meta">No subscriptions are on file.</p> : null}
        <div className="stack">
          {report.subscriptions.map((row) => (
            <article className="card" key={row.id}>
              <strong>{row.counterparty || row.category}</strong>
              <p className="meta">
                {money(row.amount_cents)} · {row.category} · {row.status}
              </p>
              <form action={pauseSubscription}>
                <input type="hidden" name="id" value={row.id} />
                <input type="hidden" name="status" value={row.status === "active" ? "paused" : "active"} />
                <button className="btn small" type="submit">
                  {row.status === "active" ? "Pause" : "Resume"}
                </button>
              </form>
            </article>
          ))}
        </div>
      </section>
    </>
  );
}
