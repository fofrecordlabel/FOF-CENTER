import { approveDraft, dismissMessage, pasteOpsMessage, recategorizeMessage } from "@/lib/ops/actions";
import { gmailCanSend, gmailClientReady, gmailConnected } from "@/lib/ops/gmail";
import { listMessages } from "@/lib/ops/store";
import { MESSAGE_CATEGORIES } from "@/lib/ops/types";
import { Banner, PageHeader, Pill } from "@/components/ui";
import { ago, money, prettyDate } from "@/lib/format";

export const metadata = { title: "Email" };

export default async function InboxPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const [messages, gmailOn, canSend, clientReady] = await Promise.all([listMessages(), gmailConnected(), gmailCanSend(), gmailClientReady()]);
  const open = messages.filter((message) => message.status !== "dismissed");
  return (
    <>
      <PageHeader
        kicker="Email intelligence"
        title="Inbox"
        lede={
          canSend
            ? "Approving a draft sends it from fofrecordlabel@gmail.com. The three-hour cycle only reads the inbox."
            : gmailOn
              ? "Gmail can read the inbox. Allow sending before a draft can go out."
              : "Paste a message, or connect Gmail. A draft is sent only after you approve it."
        }
      >
        {gmailOn || !clientReady ? null : (
          <a className="btn primary" href="/api/ops/gmail/start">
            Connect Gmail
          </a>
        )}
      </PageHeader>
      <Banner message={error} />

      <section className="card stack section">
        <h2>File a message</h2>
        <form action={pasteOpsMessage} className="form-grid">
          <label className="field">
            <span>From</span>
            <input name="from_name" placeholder="Name" />
          </label>
          <label className="field">
            <span>Email</span>
            <input name="from_email" type="email" placeholder="name@venue.com" />
          </label>
          <label className="field wide">
            <span>Subject</span>
            <input name="subject" placeholder="Booking hold" />
          </label>
          <label className="field wide">
            <span>Message</span>
            <textarea name="body" rows={6} placeholder="Paste the email" />
          </label>
          <div className="actions wide">
            <button className="btn primary" type="submit">
              File it
            </button>
          </div>
        </form>
      </section>

      <section className="section stack">
        {open.length === 0 ? <p className="meta">No messages are filed yet.</p> : null}
        {open.map((message) => (
          <article className="card stack" key={message.id}>
            <div className="section-head">
              <h2>{message.subject}</h2>
              <Pill>{message.category}</Pill>
            </div>
            <p className="meta">
              {[message.from_name, message.from_email, message.source, ago(message.created_at)].filter(Boolean).join(" · ")}
              {message.deadline ? ` · due ${prettyDate(message.deadline)}` : ""}
              {message.amount_cents ? ` · ${money(message.amount_cents)}` : ""}
            </p>
            {message.snippet ? <p>{message.snippet}</p> : null}
            {message.action_items ? <p className="meta">{message.action_items}</p> : null}
            {message.draft_body ? (
              <pre className="ops-draft">{`${message.draft_subject || ""}\n\n${message.draft_body}`}</pre>
            ) : (
              <p className="meta">No draft. Spam stays filed and unanswered.</p>
            )}
            <div className="actions">
              {message.draft_body && message.status !== "sent" && message.status !== "sending" ? (
                canSend ? (
                  <form action={approveDraft}>
                    <input type="hidden" name="id" value={message.id} />
                    <button className="btn primary" type="submit">
                      Approve and send
                    </button>
                  </form>
                ) : (
                  <a className="btn primary" href="/api/ops/gmail/start">
                    Allow sending
                  </a>
                )
              ) : null}
              {message.status === "sent" ? <Pill tone="good">Sent</Pill> : null}
              {message.status === "sending" ? <Pill>Sending</Pill> : null}
              <form action={dismissMessage}>
                <input type="hidden" name="id" value={message.id} />
                <button className="btn small" type="submit">
                  Dismiss
                </button>
              </form>
              <form action={recategorizeMessage} className="actions">
                <input type="hidden" name="id" value={message.id} />
                <select name="category" defaultValue={message.category} aria-label="Category">
                  {MESSAGE_CATEGORIES.map((category) => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </select>
                <button className="btn small" type="submit">
                  Set category
                </button>
              </form>
            </div>
          </article>
        ))}
      </section>
    </>
  );
}
