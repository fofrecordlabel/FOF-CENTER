import Link from "next/link";
import { IsrcCode } from "@/components/IsrcPlate";
import { PageHeader } from "@/components/ui";
import { compact, money, prettyDate } from "@/lib/format";
import { shownCodes } from "@/lib/isrc-catalog";
import { collectMusic, formatMusicReport } from "@/lib/ops/reports";
import { latestReport } from "@/lib/ops/store";
import { soundchartsConfigured } from "@/lib/soundcharts";
import { listTrackViews } from "@/lib/db";

export const metadata = { title: "Music intelligence" };

export default async function MusicOpsPage() {
  const [report, saved, tracks] = await Promise.all([collectMusic(), latestReport("ag_music", "performance"), listTrackViews()]);
  const coded = tracks.filter((track) => track.isrc);
  return (
    <>
      <PageHeader
        kicker="Music intelligence"
        title="Catalog watch"
        lede="Listeners, ISRC codes, original dates, royalties, and takedowns come from the catalog already on the desk."
      >
        <Link className="btn" href="/isrc">
          ISRC codes
        </Link>
        <Link className="btn" href="/catalog">
          Catalog
        </Link>
        <Link className="btn" href="/streaming">
          Streaming
        </Link>
      </PageHeader>

      <section className="glance" aria-label="Music at a glance">
        <div className="glance-card">
          <b>{compact(report.listeners)}</b>
          <span>Listeners on file</span>
        </div>
        <div className={`glance-card ${report.missingIsrc.length ? "hot" : "gain"}`}>
          <b>{report.missingIsrc.length}</b>
          <span>Missing ISRC</span>
        </div>
        <div className={`glance-card ${report.missingDate.length ? "hot" : "gain"}`}>
          <b>{report.missingDate.length}</b>
          <span>Missing original date</span>
        </div>
        <div className="glance-card">
          <b>{money(report.royaltyCents)}</b>
          <span>Royalty gross</span>
        </div>
      </section>

      <section className="section card">
        <div className="section-head">
          <h2>Performance report</h2>
          <span className="meta">{soundchartsConfigured() ? "Soundcharts is connected" : "Using saved listener logs"}</span>
        </div>
        <pre className="ops-draft">{formatMusicReport(report)}</pre>
        {saved ? <p className="meta">Last saved report {prettyDate(saved.day)}.</p> : <p className="meta">The scheduled run saves a copy of this report.</p>}
      </section>

      <section className="section">
        <div className="section-head">
          <h2>ISRC codes</h2>
          <span className="meta">{coded.length} on file</span>
        </div>
        {coded.length === 0 ? <p className="meta">No ISRC codes are saved yet. Add them on the catalog.</p> : null}
        {coded.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Track</th>
                  <th>Artist</th>
                  <th>ISRC</th>
                </tr>
              </thead>
              <tbody>
                {coded.map((track) => (
                  <tr key={track.id}>
                    <td data-label="Track">{track.title}</td>
                    <td data-label="Artist">{track.artist_name}</td>
                    <td data-label="ISRC">
                      <IsrcCode {...shownCodes(track.title, track.isrc)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>
    </>
  );
}
