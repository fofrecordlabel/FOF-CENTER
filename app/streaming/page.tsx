import { forgetSmmOrderAction, watchSmmOrders } from "@/lib/actions";
import { Banner, PageHeader, Pill } from "@/components/ui";
import { listSmmOrders, type SmmWatch } from "@/lib/db";
import { balance, orderIsRunning, statusesFor, type SmmOrderStatus } from "@/lib/smmfollows";

export const metadata = { title: "Streaming" };

type StatusRow = SmmOrderStatus | { error: string };

export default async function StreamingPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const watched = await listSmmOrders().catch(() => [] as SmmWatch[]);
  const [account, statuses] = await Promise.all([loadBalance(), loadStatuses(watched.map((row) => row.panel_order))]);
  const rows = watched.map((row) => ({ ...row, status: statuses.rows.get(row.panel_order) }));
  const running = rows.filter((row) => row.status && !("error" in row.status) && orderIsRunning(row.status.status));
  const resting = rows.filter((row) => !running.includes(row));

  return (
    <>
      <PageHeader
        kicker="SMMFollows"
        title="Streaming"
        lede="The balance, and every order number saved here. Open this page and the desk checks what is still running."
      />
      <Banner message={error || account.error || statuses.error} />
      <section className="glance" aria-label="Streaming at a glance">
        <div className="glance-card">
          <b>{account.label}</b>
          <span>Balance</span>
        </div>
        <div className="glance-card">
          <b>{running.length}</b>
          <span>Running</span>
        </div>
        <div className="glance-card">
          <b>{rows.length}</b>
          <span>Watched</span>
        </div>
        <div className="glance-card">
          <b>{resting.length}</b>
          <span>Not running</span>
        </div>
      </section>

      <OrderTable title="Running" empty="Nothing saved here is still running." rows={running} />
      <OrderTable title="Not running" empty="Finished and unknown orders show up here." rows={resting} />

      <section className="card stack section">
        <h2>Watch an order</h2>
        <p className="meta">SMMFollows does not send the full order list. Paste the order number from the panel and it stays on this page.</p>
        <form action={watchSmmOrders} className="form-grid">
          <label className="field">
            <span>Order number</span>
            <input name="orders" inputMode="numeric" required placeholder="23501" />
          </label>
          <label className="field">
            <span>Note</span>
            <input name="note" placeholder="Which song" />
          </label>
          <div className="actions wide">
            <button className="btn primary" type="submit">
              Save order
            </button>
          </div>
        </form>
      </section>
    </>
  );
}

function OrderTable({ title, empty, rows }: { title: string; empty: string; rows: Array<SmmWatch & { status?: StatusRow }> }) {
  return (
    <section className="section">
      <div className="section-head">
        <h2>{title}</h2>
        <span className="meta">{rows.length}</span>
      </div>
      {rows.length === 0 ? <p className="meta">{empty}</p> : null}
      {rows.length > 0 ? (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Order</th>
                <th>Status</th>
                <th className="num">Charge</th>
                <th className="num">Start</th>
                <th className="num">Left</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td data-label="Order">
                    <strong>{row.panel_order}</strong>
                    {row.note ? <div className="meta">{row.note}</div> : null}
                  </td>
                  <td data-label="Status">
                    <StatusPill status={row.status} />
                  </td>
                  <td className="num" data-label="Charge">
                    {row.status && !("error" in row.status) ? money(row.status.charge, row.status.currency) : "—"}
                  </td>
                  <td className="num" data-label="Start">
                    {row.status && !("error" in row.status) ? count(row.status.start_count) : "—"}
                  </td>
                  <td className="num" data-label="Left">
                    {row.status && !("error" in row.status) ? count(row.status.remains) : "—"}
                  </td>
                  <td>
                    <form action={forgetSmmOrderAction}>
                      <input type="hidden" name="id" value={row.id} />
                      <button className="btn small" type="submit">
                        Stop watching
                      </button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </section>
  );
}

function StatusPill({ status }: { status?: StatusRow }) {
  if (!status) return <Pill>Checking</Pill>;
  if ("error" in status) return <Pill tone="down">{status.error}</Pill>;
  const value = status.status;
  const tone = orderIsRunning(value) ? "high" : value.toLowerCase() === "completed" ? "good" : value.toLowerCase().includes("cancel") ? "down" : "mute";
  return <Pill tone={tone}>{value}</Pill>;
}

async function loadBalance() {
  try {
    const account = await balance();
    return { label: money(account.balance, account.currency), error: "" };
  } catch (error) {
    return { label: "—", error: error instanceof Error ? error.message : "Could not reach SMMFollows." };
  }
}

async function loadStatuses(orders: string[]) {
  if (!orders.length) return { rows: new Map<string, StatusRow>(), error: "" };
  try {
    return { rows: await statusesFor(orders), error: "" };
  } catch (error) {
    return { rows: new Map<string, StatusRow>(), error: error instanceof Error ? error.message : "Could not check orders." };
  }
}

function count(value: string) {
  const number = Number(value);
  if (!Number.isFinite(number)) return value || "—";
  return number.toLocaleString("en-US");
}

function money(value: string, currency: string) {
  const number = Number(value);
  if (!Number.isFinite(number)) return value || "—";
  try {
    return number.toLocaleString("en-US", { style: "currency", currency: currency || "USD" });
  } catch {
    return `${number.toFixed(2)} ${currency || ""}`.trim();
  }
}
