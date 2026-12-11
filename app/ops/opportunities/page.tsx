import { addOpportunity, updateOpportunityForm } from "@/lib/ops/actions";
import { listOpportunities } from "@/lib/ops/store";
import { OPPORTUNITY_KINDS } from "@/lib/ops/types";
import { RiskPill } from "@/components/OpsMark";
import { Banner, PageHeader, Pill } from "@/components/ui";
import { money, prettyDate } from "@/lib/format";

export const metadata = { title: "Opportunities" };

export default async function OpportunitiesPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const rows = await listOpportunities();
  return (
    <>
      <PageHeader
        kicker="Opportunities"
        title="Deals"
        lede="Bookings, licenses, distribution, publishing, and partnerships. Ownership language is flagged. Accepting a deal stays off this desk."
      />
      <Banner message={error} />
      <section className="card stack section">
        <h2>Add an opportunity</h2>
        <form action={addOpportunity} className="form-grid">
          <label className="field">
            <span>Title</span>
            <input name="title" required placeholder="Friday hold" />
          </label>
          <label className="field">
            <span>Type</span>
            <select name="kind" defaultValue="booking">
              {OPPORTUNITY_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {kind}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Who</span>
            <input name="counterparty" />
          </label>
          <label className="field">
            <span>Amount</span>
            <input name="amount" inputMode="decimal" placeholder="1500" />
          </label>
          <label className="field">
            <span>Follow up</span>
            <input name="follow_up_on" type="date" />
          </label>
          <label className="field wide">
            <span>Terms</span>
            <textarea name="terms" rows={4} placeholder="Paste the offer. Perpetual, buyout, and assignment language is flagged." />
          </label>
          <div className="actions wide">
            <button className="btn primary" type="submit">
              Track it
            </button>
          </div>
        </form>
      </section>
      <section className="section stack">
        {rows.length === 0 ? <p className="meta">No opportunities are on file yet.</p> : null}
        {rows.map((row) => (
          <article className="card stack" key={row.id}>
            <div className="section-head">
              <h2>{row.title}</h2>
              <span className="actions">
                <Pill>{row.kind}</Pill>
                <RiskPill risk={row.ownership_risk} />
              </span>
            </div>
            <p className="meta">
              {[row.counterparty, row.amount_cents ? money(row.amount_cents) : null, row.follow_up_on ? `follow up ${prettyDate(row.follow_up_on)}` : null, row.status]
                .filter(Boolean)
                .join(" · ")}
            </p>
            {row.risk_note ? <p>Flags: {row.risk_note}</p> : null}
            {row.terms ? <p>{row.terms}</p> : null}
            <form action={updateOpportunityForm} className="form-grid">
              <input type="hidden" name="id" value={row.id} />
              <label className="field">
                <span>Status</span>
                <select name="status" defaultValue={row.status}>
                  <option value="open">Open</option>
                  <option value="follow_up">Follow up</option>
                  <option value="declined">Declined</option>
                </select>
              </label>
              <label className="field">
                <span>Follow up</span>
                <input name="follow_up_on" type="date" defaultValue={row.follow_up_on ?? ""} />
              </label>
              <div className="actions">
                <button className="btn small" type="submit">
                  Update
                </button>
              </div>
            </form>
          </article>
        ))}
      </section>
    </>
  );
}
