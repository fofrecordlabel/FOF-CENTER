import { settleApproval } from "@/lib/ops/actions";
import { handlerLabel } from "@/lib/ops/policy";
import { listApprovals } from "@/lib/ops/store";
import { LanePill } from "@/components/OpsMark";
import { Banner, PageHeader } from "@/components/ui";
import { ago } from "@/lib/format";

export const metadata = { title: "Approvals" };

export default async function ApprovalsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const rows = await listApprovals();
  const open = rows.filter((row) => row.status === "pending" || row.status === "blocked");
  const closed = rows.filter((row) => row.status !== "pending" && row.status !== "blocked");
  return (
    <>
      <PageHeader
        kicker="Approvals"
        title="Decisions"
        lede="Yellow items can be approved or declined. Red items stay restricted. A draft is sent from the Email page after you approve it. An invoice or a site note does not pay anyone or change DNS."
      />
      <Banner message={error} />
      <section className="section stack">
        {open.length === 0 ? <p className="meta">Nothing is waiting.</p> : null}
        {open.map((row) => (
          <article className="card stack" key={row.id}>
            <div className="section-head">
              <h2>{row.title}</h2>
              <LanePill lane={row.lane} />
            </div>
            <p className="meta">{handlerLabel(row.handler)} · {ago(row.created_at)}</p>
            {row.detail ? <p>{row.detail}</p> : null}
            {row.lane === "red" || row.status === "blocked" ? (
              <form action={settleApproval}>
                <input type="hidden" name="id" value={row.id} />
                <input type="hidden" name="decision" value="seen" />
                <button className="btn" type="submit">
                  Leave restricted
                </button>
              </form>
            ) : (
              <div className="actions">
                <form action={settleApproval}>
                  <input type="hidden" name="id" value={row.id} />
                  <input type="hidden" name="decision" value="approve" />
                  <button className="btn primary" type="submit">
                    Approve
                  </button>
                </form>
                <form action={settleApproval}>
                  <input type="hidden" name="id" value={row.id} />
                  <input type="hidden" name="decision" value="deny" />
                  <button className="btn" type="submit">
                    Decline
                  </button>
                </form>
              </div>
            )}
          </article>
        ))}
      </section>
      {closed.length ? (
        <section className="section">
          <h2>Decided</h2>
          <ul className="timeline">
            {closed.map((row) => (
              <li key={row.id}>
                <time dateTime={row.decided_at || row.created_at}>{ago(row.decided_at || row.created_at)}</time>
                <div>
                  <strong>
                    {row.title} · {row.status}
                  </strong>
                  <p className="meta">{handlerLabel(row.handler)}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
