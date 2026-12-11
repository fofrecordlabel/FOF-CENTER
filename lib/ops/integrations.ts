import { gmailConfigured } from "@/lib/ops/gmail";
import { soundchartsConfigured } from "@/lib/soundcharts";

export type Integration = {
  id: string;
  name: string;
  state: string;
  uses: string;
  setup: string[];
};

function on(name: string) {
  return Boolean(process.env[name]?.trim());
}

export function integrations(): Integration[] {
  return [
    {
      id: "database",
      name: "Desk database",
      state: on("DATABASE_URL") ? "Connected" : "Missing",
      uses: "Supabase Postgres in the desk schema is the system of record for the label and for these agents.",
      setup: [
        "DATABASE_URL is already how the desk saves artists, releases, royalties, and expenses.",
        "The operations tables are created in that same schema the first time this desk opens.",
        "Google Sheets stays optional. The agents write here so the same record is not kept twice.",
      ],
    },
    {
      id: "gmail",
      name: "Gmail",
      state: gmailConfigured() ? "Connected" : "Needs a refresh token",
      uses: "Read the inbox, file inquiries, and hold drafts on this desk.",
      setup: [
        "Create an OAuth client for the FOF Google account.",
        "Request only the gmail.readonly scope.",
        "Store GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, and GMAIL_REFRESH_TOKEN on the host.",
        "Approving a draft keeps it here. This desk has no send call.",
      ],
    },
    {
      id: "netlify",
      name: "Netlify",
      state: on("NETLIFY_AUTH_TOKEN") ? "Read token stored" : "Public checks only",
      uses: "Homepage, DNS, certificate, link, and form checks. A token adds deploy state.",
      setup: [
        "Public checks run without a token for BigDeuceFOF and FOF Records.",
        "A read token can be stored as NETLIFY_AUTH_TOKEN.",
        "The token is used for a site read. Deploys, domain changes, and DNS edits are not called.",
      ],
    },
    {
      id: "soundcharts",
      name: "Spotify listeners",
      state: soundchartsConfigured() ? "Soundcharts connected" : "Listener logs only",
      uses: "Monthly listeners already sync through Soundcharts. The music agent reads those logs plus ISRC, dates, and royalties.",
      setup: [
        "SOUNDCHARTS_CLIENT_ID and SOUNDCHARTS_CLIENT_SECRET are the existing listener connection.",
        "Playlist adds and distributor statements are still entered from Spotify for Artists, Symphonic, or DistroKid.",
        "No Spotify password is stored on this desk.",
      ],
    },
    {
      id: "smm",
      name: "SMMFollows",
      state: on("SMMFOLLOWS_API_KEY") ? "Balance can be read" : "Not set",
      uses: "The finance report can read the promotion balance. Orders stay on the Streaming page.",
      setup: ["SMMFOLLOWS_API_KEY is the existing key.", "The finance agent reads the balance and does not place orders."],
    },
    {
      id: "n8n",
      name: "n8n",
      state: on("N8N_WEBHOOK_SECRET") ? "Webhook locked with a secret" : "Webhook closed",
      uses: "Push email, opportunity, and site-check events into the desk.",
      setup: [
        "Store N8N_WEBHOOK_SECRET on the host. The route stays closed until it is set.",
        "POST /api/ops/events with Authorization: Bearer and a JSON body.",
        "Accepted types: email.received, opportunity.spotted, site.ping.",
        "Send, payment, signature, delete, and DNS events are recorded and blocked.",
      ],
    },
    {
      id: "cron",
      name: "Schedule",
      state: "Every three hours",
      uses: "Green work runs on the GitHub schedule and from Run automatic work.",
      setup: [
        "The workflow uses the same DATABASE_URL secret as the listener sync.",
        "Optional Gmail, Netlify, Soundcharts, and SMMFollows secrets let those reads run in the schedule.",
        "CRON_SECRET locks POST /api/cron/ops for an outside scheduler.",
        "Failed green tasks retry up to three times, with a longer wait after each miss.",
      ],
    },
  ];
}
