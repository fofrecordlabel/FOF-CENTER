import { loadBook, saveBook } from "@/lib/ops/book";

const AGENTS = [
  ["ag_ops", "Operations", "Assigns recurring work, keeps the log, and holds anything that needs a decision."],
  ["ag_email", "Email", "Reads inquiries, files them, prepares drafts, and sends a draft after you approve it."],
  ["ag_music", "Music", "Tracks listeners, ISRC codes, release dates, royalties, and takedowns."],
  ["ag_website", "Websites", "Checks uptime, DNS, certificates, links, and forms."],
  ["ag_finance", "Finance", "Totals income, expenses, subscriptions, and marketing capital."],
  ["ag_opportunity", "Opportunities", "Tracks bookings, licenses, distribution, publishing, and partnerships."],
];

const SITES = [
  ["site_bigdeucefof", "BigDeuceFOF", "https://bigdeucefof.com"],
  ["site_fofrecords", "FOF Records", "https://fofrecords.com"],
];

export async function ensureOps() {
  const book = await loadBook();
  const now = new Date().toISOString();
  let changed = false;
  if (book.agents.length === 0) {
    book.agents = AGENTS.map(([id, name, summary]) => ({
      id,
      name,
      summary,
      status: "idle",
      last_run_at: null,
      created_at: now,
    }));
    changed = true;
  }
  const email = book.agents.find((agent) => agent.id === "ag_email");
  const emailSummary = AGENTS.find((agent) => agent[0] === "ag_email")?.[2];
  if (email && emailSummary && email.summary === "Reads inquiries, files them, and prepares drafts.") {
    email.summary = emailSummary;
    changed = true;
  }
  if (book.sites.length === 0) {
    book.sites = SITES.map(([id, name, url]) => ({
      id,
      name,
      url,
      paused: 0,
      created_at: now,
    }));
    changed = true;
  }
  if (changed) await saveBook(book);
}
