import Link from "next/link";
import { IsrcPlate } from "@/components/IsrcPlate";
import { PageHeader } from "@/components/ui";
import { listTrackViews } from "@/lib/db";
import { formatIsrc } from "@/lib/format";
import { compactIsrc, ISRC_CATALOG, matchIsrc, type IsrcRecord } from "@/lib/isrc-catalog";

export const metadata = { title: "ISRC codes" };

function byTitle(a: { title: string }, b: { title: string }) {
  return a.title.localeCompare(b.title, "en", { numeric: true, sensitivity: "base" });
}

function tagsFor(record: IsrcRecord, onDesk: boolean) {
  const tags = [record.onStatement ? "Statement 54948" : "DistroKid catalog"];
  if (record.kind === "feature") tags.unshift("Feature");
  if (!onDesk && record.kind === "master") tags.push("Not on a cover yet");
  return tags;
}

export default async function IsrcPage() {
  const tracks = await listTrackViews();
  const masters = ISRC_CATALOG.filter((record) => record.kind === "master").sort(byTitle);
  const features = ISRC_CATALOG.filter((record) => record.kind === "feature").sort(byTitle);
  const onStatement = masters.filter((record) => record.onStatement || record.alsoOnStatement).length;
  const outside = tracks
    .filter((track) => !matchIsrc(track.title))
    .sort(byTitle);

  return (
    <>
      <PageHeader
        kicker="BigDeuceFOF"
        title="ISRC codes"
        lede="Every recording code from the DistroKid catalog, checked against statement 54948. The MLC annual summary is Noah McBride, member P525I9."
      >
        <Link className="btn" href="/catalog">
          Catalog
        </Link>
      </PageHeader>

      <section className="glance" aria-label="ISRC catalog at a glance">
        <div className="glance-card">
          <b>{masters.length}</b>
          <span>Masters in the catalog</span>
        </div>
        <div className="glance-card gain">
          <b>{onStatement}</b>
          <span>On statement 54948</span>
        </div>
        <div className="glance-card">
          <b>{features.length}</b>
          <span>Features</span>
        </div>
        <div className={`glance-card ${outside.some((track) => !track.isrc) ? "hot" : "gain"}`}>
          <b>{outside.filter((track) => !track.isrc).length}</b>
          <span>Masters still open</span>
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <h2>Masters</h2>
          <span className="meta">{masters.length} codes</span>
        </div>
        <div className="isrc-wall">
          {masters.map((record) => {
            const track = tracks.find((item) => matchIsrc(item.title)?.title === record.title);
            const filed = compactIsrc(track?.isrc);
            const known = new Set([compactIsrc(record.isrc), compactIsrc(record.also)].filter(Boolean));
            const warn = filed && !known.has(filed) ? `Desk still has ${formatIsrc(filed)}` : undefined;
            return (
              <IsrcPlate
                key={record.isrc}
                title={record.title}
                isrc={record.isrc}
                also={record.also}
                href={track ? `/catalog#trk-${track.id}` : undefined}
                tags={tagsFor(record, Boolean(track))}
                alsoTags={record.also ? [record.alsoOnStatement ? "Statement 54948" : "DistroKid catalog"] : undefined}
                upc={record.upc}
                alsoUpc={record.alsoUpc}
                warn={warn}
              />
            );
          })}
        </div>
      </section>

      <section className="section">
        <div className="section-head">
          <h2>Features</h2>
          <span className="meta">{features.length}</span>
        </div>
        <div className="isrc-wall">
          {features.map((record) => (
            <IsrcPlate key={record.isrc} title={record.title} isrc={record.isrc} tags={tagsFor(record, false)} />
          ))}
        </div>
      </section>

      {outside.length ? (
        <section className="section">
          <div className="section-head">
            <h2>On the desk, outside this catalog</h2>
            <span className="meta">{outside.length}</span>
          </div>
          <div className="isrc-wall">
            {outside.map((track) => (
              <IsrcPlate
                key={track.id}
                title={track.title}
                isrc={track.isrc}
                href={`/catalog#trk-${track.id}`}
                tags={track.isrc ? ["Filed on the desk"] : ["Still open"]}
              />
            ))}
          </div>
        </section>
      ) : null}
    </>
  );
}
