import { headers } from "next/headers";
import { assignOpsTask, completeManualTask, runAutomaticWork } from "@/lib/ops/actions";
import { ensureHostSecrets } from "@/lib/ops/host-secrets";
import { integrations } from "@/lib/ops/integrations";
import { currentDeskDay, listAgents, listApprovals, listEvents, listTasks } from "@/lib/ops/store";
import { LanePill } from "@/components/OpsMark";
import { Banner, PageHeader, Pill } from "@/components/ui";
import { ago } from "@/lib/format";

export const metadata = { title: "Operations" };

function taskTone(status: string) {
  if (status === "completed") return "good";
  if (status === "failed") return "down";
  if (status === "running") return "high";
  return "mute";
}

export default async function OpsHome({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const [agents, tasks, approvals, events, secrets] = await Promise.all([
    listAgents(),
    listTasks(),
    listApprovals(),
    listEvents(),
    ensureHostSecrets(),
  ]);
  const headerList = await headers();
  const host = headerList.get("x-forwarded-host") || headerList.get("host") || "";
  const proto = headerList.get("x-forwarded-proto") || "https";
  const origin = host ? `${proto}://${host}` : "";
  const feeds = await integrations({ origin, n8nReady: Boolean(secrets.n8n) });
  const day = currentDeskDay();
  const completed = tasks.filter((task) => task.status === "completed" && task.idempotency_key.includes(day));
  const waiting = tasks.filter(
    (task) => task.status === "pending" || task.status === "running" || (task.status === "failed" && task.attempts < task.max_attempts)
  );
  const failed = tasks.filter((task) => task.status === "failed" && task.attempts >= task.max_attempts);
  const pendingApprovals = approvals.filter((item) => item.status === "pending" || item.status === "blocked");

  return (
    <>
      <PageHeader
        kicker="Operations"
        title="Command"
        lede="Six agents run the reading, sorting, and reporting. Mail goes out only after you approve a draft. Payments, signatures, deletes, and domain changes stay stopped."
      >
        <form action={runAutomaticWork}>
          <button className="btn primary" type="submit">
            Run automatic work
          </button>
        </form>
      </PageHeader>
      <Banner message={error} />

      <section className="glance" aria-label="Operations at a glance">
        <a className="glance-card gain" href="/ops/activity">
          <b>{completed.length}</b>
          <span>Completed today</span>
        </a>
        <a className="glance-card" href="#tasks">
          <b>{waiting.length}</b>
          <span>Pending</span>
        </a>
        <a className={`glance-card ${failed.length ? "hot" : ""}`} href="#tasks">
          <b>{failed.length}</b>
          <span>Failed</span>
        </a>
        <a className={`glance-card ${pendingApprovals.length ? "hot" : ""}`} href="/ops/approvals">
          <b>{pendingApprovals.length}</b>
          <span>Need you</span>
        </a>
      </section>

      <section className="section ops-lanes">
        <article className="card">
          <h2>Green · automatic</h2>
          <p>Read, sort, calculate, monitor, update the log, and write reports. The schedule runs this every three hours.</p>
        </article>
        <article className="card">
          <h2>Yellow · approval</h2>
          <p>Drafts, proposed invoices, new directory contacts, site notes, and follow-up updates. Approving a draft keeps it on the desk.</p>
        </article>
        <article className="card">
          <h2>Red · restricted</h2>
          <p>Signing, payments, deletions, accepting a deal, giving up rights, and domain or DNS changes. These are recorded and stopped.</p>
        </article>
      </section>

      <section className="section">
        <div className="section-head">
          <h2>Agents</h2>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Agent</th>
                <th>Work</th>
                <th>Last run</th>
              </tr>
            </thead>
            <tbody>
              {agents.map((agent) => {
                const attention =
                  failed.some((task) => task.agent_id === agent.id) ||
                  pendingApprovals.some((item) => item.agent_id === agent.id);
                return (
                  <tr key={agent.id}>
                    <td data-label="Agent">
                      <strong>{agent.name}</strong>
                      {attention ? <div><Pill tone="high">Needs a look</Pill></div> : null}
                    </td>
                    <td data-label="Work">{agent.summary}</td>
                    <td data-label="Last run">{agent.last_run_at ? ago(agent.last_run_at) : "Not yet"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="section card stack" id="tasks">
        <h2>Assign a task</h2>
        <form action={assignOpsTask} className="form-grid">
          <label className="field">
            <span>Agent</span>
            <select name="agent_id" required>
              {agents.map((agent) => (
                <option key={agent.id} value={agent.id}>
                  {agent.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Lane</span>
            <select name="lane" defaultValue="green">
              <option value="green">Green · track it</option>
              <option value="yellow">Yellow · needs approval</option>
              <option value="red">Red · record and stop</option>
            </select>
          </label>
          <label className="field wide">
            <span>Title</span>
            <input name="title" required maxLength={180} placeholder="Review the Atlanta hold" />
          </label>
          <label className="field wide">
            <span>Detail</span>
            <input name="detail" maxLength={1000} placeholder="Optional note" />
          </label>
          <div className="actions wide">
            <button className="btn primary" type="submit">
              Assign
            </button>
          </div>
        </form>
      </section>

      <section className="section">
        <div className="section-head">
          <h2>Tasks</h2>
          <span className="meta">{tasks.length}</span>
        </div>
        {tasks.length === 0 ? <p className="meta">The first automatic run will file today’s green work.</p> : null}
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Task</th>
                <th>Lane</th>
                <th>Status</th>
                <th>Tries</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {tasks.map((task) => (
                <tr key={task.id}>
                  <td data-label="Task">
                    <strong>{task.title}</strong>
                    {task.last_error ? <div className="meta">{task.last_error}</div> : null}
                    {task.result ? <div className="meta">{task.result}</div> : null}
                  </td>
                  <td data-label="Lane">
                    <LanePill lane={task.lane} />
                  </td>
                  <td data-label="Status">
                    <Pill tone={taskTone(task.status)}>{task.status}</Pill>
                  </td>
                  <td data-label="Tries">
                    {task.attempts}/{task.max_attempts}
                  </td>
                  <td>
                    {task.job === "manual" && task.status !== "completed" ? (
                      <form action={completeManualTask}>
                        <input type="hidden" name="id" value={task.id} />
                        <button className="btn small" type="submit">
                          Done
                        </button>
                      </form>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <h2>Connections</h2>
        </div>
        <div className="stack">
          {feeds.map((item) => (
            <article className="card" key={item.id}>
              <div className="section-head">
                <h2>{item.name}</h2>
                <Pill tone={item.state.includes("Missing") || item.state.includes("Needs") || item.state.includes("closed") || item.state === "Not set" ? "high" : "good"}>
                  {item.state}
                </Pill>
              </div>
              <p>{item.uses}</p>
              <ul>
                {item.setup.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      </section>

      <section className="section card">
        <div className="section-head">
          <h2>Latest activity</h2>
          <a href="/ops/activity">Full log</a>
        </div>
        {events.length === 0 ? <p className="meta">The log is empty until the first run.</p> : null}
        <ul className="timeline">
          {events.slice(0, 8).map((item) => (
            <li key={item.id}>
              <time dateTime={item.created_at}>{ago(item.created_at)}</time>
              <div>
                <strong>{item.message}</strong>
                {item.detail ? <p className="meta">{item.detail}</p> : null}
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="section card">
        <h2>n8n event</h2>
        <p className="meta">POST {origin || ""}/api/ops/events with the webhook secret. Include an idempotency_key so a retry does not file the same record twice.</p>
        <p className="meta">Authorization: Bearer {secrets.n8n}</p>
        <pre className="ops-code">{`{
  "type": "email.received",
  "idempotency_key": "n8n-message-id",
  "from_name": "Venue",
  "from_email": "bookings@example.com",
  "subject": "Hold for Friday",
  "text": "Can we book BIGDEUCEFOF on 2026-12-20 for $1500?"
}`}</pre>
      </section>
    </>
  );
}
