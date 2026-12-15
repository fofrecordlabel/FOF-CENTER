import { gmailCanSend, gmailConnected } from "@/lib/ops/gmail";
import { grokConnected } from "@/lib/ops/grok";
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

export async function integrations(link?: { origin: string; n8nReady: boolean }): Promise<Integration[]> {
  const [gmail, canSend, grok] = await Promise.all([gmailConnected(), gmailCanSend(), grokConnected()]);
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
      state: !gmail ? "Needs a refresh token" : canSend ? "Can send after approval" : "Read only",
      uses: "Read the inbox, file inquiries, and send a draft after you approve it.",
      setup: [
        "The Google client is a personal web client for fofrecordlabel@gmail.com.",
        "Its redirect URI is https://fofrecordssystem.netlify.app/api/ops/gmail/callback.",
        "The connect link asks to read the inbox and to send mail you approve.",
        "The three-hour cycle only reads. A draft goes out from the Email page after you approve it. Webhooks still cannot send.",
      ],
    },
    {
      id: "grok",
      name: "Grok",
      state: grok ? "Key saved" : "Key needed",
      uses: "Reads new Gmail and writes a short update on the desk. Mail still goes out only after you approve a draft.",
      setup: [
        "Save the key on the desk under Updates. It stays in the desk settings and is not shown again.",
        "XAI_API_KEY on the host is used when it is already set.",
        "Pull updates on the desk, or wait for the mail check. Each message is filed once.",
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
      state: on("N8N_WEBHOOK_SECRET") || link?.n8nReady ? "Webhook ready" : "Webhook closed",
      uses: "Push email, opportunity, and site-check events into the desk.",
      setup: [
        `POST ${link?.origin || ""}/api/ops/events with Authorization: Bearer and the secret shown under n8n event.`,
        "Accepted types: email.received, opportunity.spotted, site.ping.",
        "Send, payment, signature, delete, and DNS events are recorded and blocked.",
        "Point an n8n HTTP Request node at that address. The secret stays in the desk database.",
      ],
    },
    {
      id: "cron",
      name: "Schedule",
      state: "Every three hours",
      uses: "Green work runs from the desk site every three hours, from GitHub on the same cadence, and from Run automatic work.",
      setup: [
        "The site schedule uses the database the desk already has. No extra cron password is required.",
        "Email and website checks are hourly. Music, finance, and follow-ups are daily.",
        "Gmail, Netlify, Soundcharts, and SMMFollows reads run when those values are already on the host.",
        "Failed green tasks retry up to three times, with a longer wait after each miss.",
      ],
    },
  ];
}
