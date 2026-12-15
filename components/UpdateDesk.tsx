import Link from "next/link";
import { pullMailUpdates, saveGrokKey } from "@/lib/ops/actions";
import { gmailClientReady, gmailConnected } from "@/lib/ops/gmail";
import { grokConnected } from "@/lib/ops/grok";
import { SubmitButton } from "@/components/controls";
import { Field, Pill } from "@/components/ui";
import { listLogs } from "@/lib/db";
import { prettyDate } from "@/lib/format";

export async function UpdateDesk() {
  let gmail = false;
  let clientReady = false;
  let grok = false;
  let updates: Awaited<ReturnType<typeof listLogs>> = [];
  try {
    [gmail, clientReady, grok, updates] = await Promise.all([
      gmailConnected(),
      gmailClientReady(),
      grokConnected(),
      listLogs().then((rows) => rows.filter((entry) => entry.kind === "mail" || entry.link?.startsWith("gmail:")).slice(0, 6)),
    ]);
  } catch {
    gmail = false;
    clientReady = false;
    grok = false;
    updates = [];
  }
  return (
    <section className="card stack" id="updates">
      <div className="section-head">
        <div>
          <p className="kicker">Grok and Gmail</p>
          <h2>Updates</h2>
        </div>
        <Link href="/log" className="meta">
          Daily log
        </Link>
      </div>
      <p className="meta">Connect Gmail, save a Grok key, and new mail can land here as a desk update.</p>
      <div className="actions">
        {gmail ? <Pill tone="good">Gmail connected</Pill> : null}
        {grok ? <Pill tone="good">Grok connected</Pill> : <Pill>Grok key needed</Pill>}
        {gmail ? null : clientReady ? (
          <a className="btn primary" href="/api/ops/gmail/start">
            Connect Gmail
          </a>
        ) : (
          <span className="meta">The Gmail client is not stored on this site yet.</span>
        )}
        {gmail ? (
          <form action={pullMailUpdates}>
            <input type="hidden" name="next" value="/" />
            <SubmitButton label="Pull updates" className="btn primary" />
          </form>
        ) : null}
      </div>
      <form action={saveGrokKey} className="form-grid compact-form">
        <input type="hidden" name="next" value="/" />
        <Field label={grok ? "Replace the Grok key" : "Grok API key"} hint="Saved on the desk. It is not shown again." wide>
          <input name="key" type="password" autoComplete="off" spellCheck={false} placeholder="xai-..." />
        </Field>
        <div className="actions wide">
          <SubmitButton label={grok ? "Replace key" : "Save Grok key"} />
          {grok ? (
            <button className="btn" type="submit" name="clear" value="1">
              Remove key
            </button>
          ) : null}
        </div>
      </form>
      {updates.length === 0 ? <p className="meta">No mail updates yet.</p> : null}
      {updates.map((entry) => (
        <article className="update-line" key={entry.id}>
          <strong>{entry.title}</strong>
          <p className="meta">
            {prettyDate(entry.log_date)}
            {entry.platform ? ` · ${entry.platform}` : ""}
            {grok ? " · Grok" : ""}
          </p>
          {entry.body ? <p>{entry.body}</p> : null}
        </article>
      ))}
    </section>
  );
}
