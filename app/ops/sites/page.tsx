import { addOpsSite, pauseOpsSite } from "@/lib/ops/actions";
import { listChecks, listSites } from "@/lib/ops/store";
import { Banner, PageHeader, Pill } from "@/components/ui";
import { ago } from "@/lib/format";

export const metadata = { title: "Websites" };

export default async function SitesPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const [sites, checks] = await Promise.all([listSites(), listChecks()]);
  return (
    <>
      <PageHeader
        kicker="Website operations"
        title="Sites"
        lede="Checks cover the homepage, DNS, the certificate, same-site links, and a contact form. Fixes are proposed here. Domain and DNS settings are not changed."
      />
      <Banner message={error} />
      <section className="section stack">
        {sites.map((site) => {
          const latest = checks.find((check) => check.site_id === site.id);
          return (
            <article className="card stack" key={site.id}>
              <div className="section-head">
                <h2>{site.name}</h2>
                {site.paused ? <Pill tone="mute">Paused</Pill> : latest ? <Pill tone={latest.ok ? "good" : "down"}>{latest.ok ? "Healthy" : "Needs a look"}</Pill> : <Pill>Not checked</Pill>}
              </div>
              <p>
                <a href={site.url}>{site.url}</a>
              </p>
              {latest ? (
                <p className="meta">
                  Last check {ago(latest.checked_at)}
                  {latest.http_status ? ` · HTTP ${latest.http_status}` : ""}
                  {latest.ssl_days != null ? ` · certificate ${latest.ssl_days} days` : ""}
                  {latest.latency_ms != null ? ` · ${latest.latency_ms} ms` : ""}
                </p>
              ) : (
                <p className="meta">Run automatic work to check this site.</p>
              )}
              {latest?.detail ? <p>{latest.detail}</p> : null}
              <form action={pauseOpsSite}>
                <input type="hidden" name="id" value={site.id} />
                <input type="hidden" name="paused" value={site.paused ? "0" : "1"} />
                <button className="btn small" type="submit">
                  {site.paused ? "Resume checks" : "Pause checks"}
                </button>
              </form>
            </article>
          );
        })}
      </section>
      <section className="card stack section">
        <h2>Watch another site</h2>
        <form action={addOpsSite} className="form-grid">
          <label className="field">
            <span>Name</span>
            <input name="name" required placeholder="FOF Records" />
          </label>
          <label className="field">
            <span>Address</span>
            <input name="url" required placeholder="https://example.com" />
          </label>
          <div className="actions wide">
            <button className="btn primary" type="submit">
              Add site
            </button>
          </div>
        </form>
      </section>
    </>
  );
}
