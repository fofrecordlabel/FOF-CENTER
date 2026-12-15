import Link from "next/link";
import { clearSampleDesk } from "@/lib/actions";
import { ConfirmSubmit } from "@/components/controls";
import { DailyTodos, PostNotifications } from "@/components/DeskToday";
import { UpdateDesk } from "@/components/UpdateDesk";
import { ListenerBoard, type ChartMark } from "@/components/ListenerBoard";
import { QuickLinks } from "@/components/QuickLinks";
import { Balance, Banner, Mono, PageHeader, Pill } from "@/components/ui";
import { dashboard, hasSample, listArtists, listExpenses, listListenerLogs, listLogs, listPostChecks, listReleaseViews, listTodos, rosterRows } from "@/lib/db";
import { dayStats, reminderMinutes } from "@/lib/checklist";
import { ago, compact, deskMinutes, money, prettyDate, today } from "@/lib/format";
import { POST_SLOTS } from "@/lib/posts";
import { spendMarks } from "@/lib/promo";
import { LOG_KINDS, STAGES, labelFor, lineClass, priorityTone, statusTone, RELEASE_STATUSES } from "@/lib/labels";
import { soundchartsConfigured, spotifyArtistId } from "@/lib/soundcharts";

export const metadata = { title: "Desk" };

export default async function DeskPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const day = today();
  const [desk, sample, roster, artists, listenerLogs, logs, todos, releaseViews, posted, expenses] = await Promise.all([
    dashboard(),
    hasSample(),
    rosterRows(),
    listArtists(),
    listListenerLogs(),
    listLogs(),
    listTodos(),
    listReleaseViews(),
    listPostChecks(day),
    listExpenses(),
  ]);
  const doneLogs = logs.filter((entry) => entry.status !== "planned");
  const todayCount = doneLogs.filter((entry) => entry.log_date === day).length;
  const todayLogs = doneLogs.filter((entry) => entry.log_date === day).slice(0, 8);
  const releases = releaseViews.map((release) => ({ id: release.id, title: release.title }));
  const todayChecks = dayStats(todos.filter((todo) => todo.todo_date === day));
  const listenerTotal = artists.reduce((sum, artist) => sum + (artist.monthly_listeners ?? 0), 0);
  const listenerMove = listenerLogs
    .slice()
    .sort((a, b) => a.log_date.localeCompare(b.log_date) || a.created_at.localeCompare(b.created_at))
    .slice(-2)
    .reduce((move, log, index, pair) => (index === 0 ? move : log.listeners - pair[0].listeners), 0);
  const hasListeners = artists.some((artist) => artist.monthly_listeners != null);
  const duePosts = logs.filter((entry) => entry.status === "planned" && entry.kind === "post" && entry.log_date <= day);
  const postedSlots = new Set(posted.map((row) => row.slot_time));
  const minute = deskMinutes();
  const openPostTimes = POST_SLOTS.filter((slot) => !postedSlots.has(slot.time) && (reminderMinutes(slot.time) ?? 0) <= minute).length;
  const checkPct = todayChecks.total ? Math.round((todayChecks.done / todayChecks.total) * 100) : 0;
  const moveLabel = !hasListeners ? null : listenerMove > 0 ? `+${compact(listenerMove)}` : listenerMove < 0 ? compact(listenerMove) : "Flat";

  return (
    <>
      {sample ? (
        <div className="sample">
          <p>Sample artists are fiction, so you can see a full label file. Clear them when you are ready to run real ones.</p>
          <form action={clearSampleDesk}>
            <ConfirmSubmit className="btn" label="Clear sample artists" message="Remove the sample roster, pipeline, deals, and masters? Artists you added stay." />
          </form>
        </div>
      ) : null}
      <PageHeader
        kicker="Label desk"
        title="FOF Records"
        lede="Log the monthly listeners. The line shows the gain or the drop, and how far it is from 100K."
      >
        <Link className="btn" href="/ops">
          Operations
        </Link>
        <Link className="btn primary" href="/artists/new">
          Add artist
        </Link>
      </PageHeader>
      <Banner message={error} />

      <section className="glance" aria-label="Desk at a glance">
        <a className={`glance-card ${listenerMove < 0 ? "drop" : listenerMove > 0 ? "gain" : ""}`} href="#listeners">
          <div className="glance-top">
            <b>{hasListeners ? compact(listenerTotal) : "—"}</b>
            {moveLabel ? <em className={listenerMove > 0 ? "up" : listenerMove < 0 ? "down" : ""}>{moveLabel}</em> : null}
          </div>
          <div className="glance-bar" aria-hidden>
            <i style={{ width: `${Math.max(6, Math.min(100, hasListeners ? (listenerTotal / 100000) * 100 : 0))}%` }} />
          </div>
          <span>Monthly listeners</span>
        </a>
        <Link className={`glance-card ${todayChecks.total > 0 && todayChecks.done === todayChecks.total ? "gain" : ""}`} href="/checklist">
          <div className="glance-top">
            <b>{todayChecks.total ? `${todayChecks.done}/${todayChecks.total}` : "—"}</b>
            <i className="glance-ring" style={{ ["--fill" as string]: `${checkPct}%` }} aria-hidden />
          </div>
          <span className="pips" aria-hidden>
            {Array.from({ length: 7 }, (_, index) => (
              <i key={index} className={index < (todayChecks.total ? Math.round((todayChecks.done / todayChecks.total) * 7) : 0) ? "on" : undefined} />
            ))}
          </span>
          <span>Checklist today</span>
        </Link>
        <a className={`glance-card ${duePosts.length + openPostTimes > 0 ? "hot" : ""}`} href="#today">
          <div className="glance-top">
            <b>{duePosts.length + openPostTimes}</b>
            <span className="slot-dots" aria-hidden>
              {POST_SLOTS.map((slot) => {
                const postedSlot = postedSlots.has(slot.time);
                const due = !postedSlot && (reminderMinutes(slot.time) ?? 0) <= minute;
                return <i key={slot.time} className={postedSlot ? "done" : due ? "due" : undefined} />;
              })}
            </span>
          </div>
          <span>Posts due</span>
        </a>
        <Link className={`glance-card ${todayCount > 0 ? "gain" : ""}`} href="/log">
          <div className="glance-top">
            <b>{todayCount}</b>
          </div>
          <div className="kind-row" aria-hidden>
            {todayLogs.slice(0, 3).map((entry) => (
              <i key={entry.id}>{labelFor(LOG_KINDS, entry.kind).slice(0, 1)}</i>
            ))}
          </div>
          <span>Logged today</span>
        </Link>
      </section>

      <section className="section">
        <div className="section-head">
          <h2>Open a desk</h2>
          <Link href="/links">All links</Link>
        </div>
        <QuickLinks mode="dock" />
      </section>

      <section className="section stack" id="listeners">
        {artists.map((artist) => (
          <ListenerBoard
            key={artist.id}
            artist={artist}
            logs={listenerLogs.filter((log) => log.artist_id === artist.id)}
            marks={[...doneLogs.filter((entry) => entry.artist_id === artist.id).map(chartMark), ...spendMarks(expenses)]}
            next="/"
            canPull={soundchartsConfigured() && Boolean(spotifyArtistId(artist.spotify_url))}
          />
        ))}
      </section>

      <section className="section stack" id="today">
        <PostNotifications posts={duePosts} posted={[...postedSlots]} />
        <UpdateDesk />
        <DailyTodos todos={todos} releases={releases} />
      </section>

      <div className="desk-more">
      <section className="section stats">
        <Link className="stat" href="/roster">
          <b>{desk.rosterCount}</b>
          <span>On the roster</span>
        </Link>
        <Link className="stat" href="/pipeline">
          <b>{desk.pipelineCount}</b>
          <span>In A&R</span>
        </Link>
        <Link className="stat" href="/pipeline">
          <b>{desk.offerCount}</b>
          <span>Offer or legal</span>
        </Link>
        <Link className="stat" href="/catalog">
          <b>{money(desk.unrecouped)}</b>
          <span>Unrecouped</span>
        </Link>
        <Link className="stat" href="/catalog">
          <b className="good-text">{money(desk.payable)}</b>
          <span>Past recoupment</span>
        </Link>
      </section>

      <section className="section card">
        <div className="section-head">
          <h2>Today</h2>
          <span className="actions">
            <Link href="/week">Week ahead</Link>
            <Link href="/log">Daily log</Link>
          </span>
        </div>
        {todayLogs.length ? (
          todayLogs.map((entry) => (
            <div className="log-row" key={entry.id}>
              <span className="kind-mark">{labelFor(LOG_KINDS, entry.kind)}</span>
              <div>
                <strong>{entry.title}</strong>
                {entry.body ? <p className="meta">{entry.body}</p> : null}
              </div>
            </div>
          ))
        ) : (
          <p className="meta">Nothing posted, no promo run, and no blog yet today.</p>
        )}
      </section>

      <section className="section grid-2">
        <article className="card">
          <div className="section-head">
            <h2>Needs a decision</h2>
            <Link href="/pipeline">Pipeline</Link>
          </div>
          {desk.hot.length ? (
            desk.hot.map((artist) => (
              <Link className="line" key={artist.id} href={`/artists/${artist.id}`}>
                <Mono name={artist.name} image={artist.image_url} />
                <div>
                  <strong>{artist.name}</strong>
                  <span>
                    {labelFor(STAGES, artist.stage)}
                    {artist.genre ? ` · ${artist.genre}` : ""}
                    {artist.base_city ? ` · ${artist.base_city}` : ""}
                  </span>
                </div>
                <Pill tone={priorityTone(artist.priority)}>{artist.priority}</Pill>
              </Link>
            ))
          ) : (
            <p className="meta">Nothing is waiting. The pipeline is quiet.</p>
          )}
        </article>
        <article className="card stack">
          <div className="section-head">
            <h2>On the calendar</h2>
            <Link href="/releases">Releases</Link>
          </div>
          {desk.coming.map((release) => (
            <Link className={lineClass(release.status)} key={release.id} href={`/releases/${release.id}`}>
              <Mono name={release.title} image={release.cover_url} />
              <div>
                <strong>{release.title}</strong>
                <span>
                  {release.artist_name} · {labelFor(RELEASE_STATUSES, release.status)}
                  {release.original_release_date ? ` · original ${prettyDate(release.original_release_date)}` : ""}
                  {release.release_date ? ` · street ${prettyDate(release.release_date)}` : ""}
                </span>
              </div>
              <Pill tone={statusTone(release.status)}>{labelFor(RELEASE_STATUSES, release.status)}</Pill>
            </Link>
          ))}
          {desk.due.map((project) => (
            <Link className="line" key={project.id} href={project.artist_id ? `/artists/${project.artist_id}#budgets` : "/projects"}>
              <Mono name={project.name} />
              <div>
                <strong>{project.name}</strong>
                <span>
                  {project.artist_name || "Label"} · {project.overdue ? "Overdue" : "Due"} {prettyDate(project.due_date)}
                </span>
              </div>
              <Pill tone={project.overdue ? "high" : "sky"}>{project.overdue ? "Overdue" : "Due"}</Pill>
            </Link>
          ))}
          {desk.coming.length === 0 && desk.due.length === 0 ? <p className="meta">No dated releases or open budgets in the next three weeks.</p> : null}
        </article>
      </section>

      <section className="section">
        <div className="section-head">
          <h2>Roster balances</h2>
          <Link href="/roster">Full roster</Link>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Artist</th>
                <th>Listeners</th>
                <th className="num">Advance</th>
                <th className="num">Balance</th>
              </tr>
            </thead>
            <tbody>
              {roster.map((row) => (
                <tr key={row.artist.id}>
                  <td data-label="Artist">
                    <div className="brand-name">
                      <Mono name={row.artist.name} image={row.artist.image_url} />
                      <Link className="rowlink" href={`/artists/${row.artist.id}`}>
                        {row.artist.name}
                      </Link>
                    </div>
                    <div className="meta">{row.artist.genre}</div>
                  </td>
                  <td data-label="Listeners">{compact(row.artist.monthly_listeners)}</td>
                  <td className="num" data-label="Advance">{money(row.advance)}</td>
                  <td className="num" data-label="Balance">
                    <Balance cents={row.balance} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="section card">
        <h2>Latest on the desk</h2>
        <ul className="timeline">
          {desk.activity.map((item) => (
            <li key={item.id}>
              <time dateTime={item.created_at}>{ago(item.created_at)}</time>
              <div>
                <strong>{item.artist_name ? `${item.artist_name} · ` : ""}{item.action}</strong>
                <p className="meta">{item.detail}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>
      </div>
    </>
  );
}

function chartMark(entry: { id: string; log_date: string; kind: string; title: string }): ChartMark {
  return { id: entry.id, log_date: entry.log_date, kind: entry.kind, title: entry.title };
}
