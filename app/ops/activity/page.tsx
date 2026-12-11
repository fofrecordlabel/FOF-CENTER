import { LanePill } from "@/components/OpsMark";
import { PageHeader } from "@/components/ui";
import { ago } from "@/lib/format";
import { listEvents } from "@/lib/ops/store";

export const metadata = { title: "Activity" };

export default async function ActivityPage() {
  const events = await listEvents();
  return (
    <>
      <PageHeader
        kicker="Operations"
        title="Activity"
        lede="Every automatic run, filed message, approval, and blocked action lands here. Duplicate keys are skipped."
      />
      {events.length === 0 ? <p className="meta">Nothing has been logged yet.</p> : null}
      <ul className="timeline">
        {events.map((item) => (
          <li key={item.id}>
            <time dateTime={item.created_at}>{ago(item.created_at)}</time>
            <div>
              <strong>
                <LanePill lane={item.lane} /> {item.message}
              </strong>
              {item.detail ? <p className="meta">{item.detail}</p> : null}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
