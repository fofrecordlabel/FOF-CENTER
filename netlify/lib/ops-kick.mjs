import { randomBytes } from "node:crypto";
import postgres from "postgres";

function deskUrl(raw) {
  let url = raw.includes(".pooler.supabase.com:5432")
    ? raw.replace(".pooler.supabase.com:5432", ".pooler.supabase.com:6543")
    : raw;
  if (!url.includes("search_path")) {
    url += `${url.includes("?") ? "&" : "?"}options=-c%20search_path%3Ddesk%2Cpublic%20-c%20statement_timeout%3D45000`;
  }
  return url;
}

function setting(book, name) {
  return book.settings?.find((item) => item.name === name)?.value || "";
}

async function mint(sql, book, name) {
  const current = setting(book, name);
  if (current) return current;
  const created = randomBytes(32).toString("hex");
  book.settings = book.settings || [];
  book.settings.push({ name, value: created });
  return created;
}

export async function runOpsCycle() {
  if (process.env.CONTEXT && process.env.CONTEXT !== "production") {
    return { status: 200, body: "skipped" };
  }
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) return { status: 500, body: "DATABASE_URL is not set" };
  const origin = (process.env.URL || process.env.DEPLOY_PRIME_URL || "").replace(/\/$/, "");
  if (!origin) return { status: 500, body: "site URL is not set" };
  const sql = postgres(deskUrl(databaseUrl), {
    ssl: "require",
    prepare: false,
    max: 1,
    idle_timeout: 2,
    connect_timeout: 8,
  });
  try {
    const found = await sql`SELECT value FROM desk.meta WHERE name = ${"ops_store"}`;
    const book = found[0]?.value ? JSON.parse(found[0].value) : { settings: [] };
    const secret = await mint(sql, book, "cron_secret");
    await mint(sql, book, "n8n_webhook_secret");
    await sql`
      INSERT INTO desk.meta (name, value)
      VALUES (${"ops_store"}, ${JSON.stringify(book)})
      ON CONFLICT (name) DO UPDATE SET value = EXCLUDED.value
    `;
    if (!secret) return { status: 500, body: "cron secret missing" };
    const response = await fetch(`${origin}/api/cron/ops`, {
      method: "POST",
      headers: { Authorization: `Bearer ${secret}` },
      signal: AbortSignal.timeout(25000),
    });
    const body = await response.text();
    return { status: response.status, body: body.slice(0, 500) };
  } finally {
    await sql.end({ timeout: 2 });
  }
}

export async function gmailProbe() {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  const clientId = process.env.GMAIL_CLIENT_ID?.trim();
  const clientSecret = process.env.GMAIL_CLIENT_SECRET?.trim();
  if (!databaseUrl?.startsWith("postgres") || !clientId || !clientSecret) {
    return { connected: false, error: "Gmail client is not available to the build." };
  }
  const sql = postgres(deskUrl(databaseUrl), {
    ssl: "require",
    prepare: false,
    max: 1,
    idle_timeout: 2,
    connect_timeout: 8,
  });
  try {
    const found = await sql`SELECT value FROM desk.meta WHERE name = ${"ops_store"}`;
    const book = found[0]?.value ? JSON.parse(found[0].value) : { settings: [] };
    const refresh = setting(book, "gmail_refresh_token").trim();
    if (!refresh) return { connected: false, error: "No refresh token is stored." };
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refresh,
        grant_type: "refresh_token",
      }),
    });
    const token = await tokenResponse.json();
    if (!tokenResponse.ok || !token.access_token) {
      return { connected: false, error: token.error || "Gmail token refresh failed." };
    }
    const profileResponse = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/profile", {
      headers: { Authorization: `Bearer ${token.access_token}` },
    });
    const profile = await profileResponse.json();
    if (!profileResponse.ok) return { connected: false, error: profile.error?.message || "Gmail profile failed." };
    const listResponse = await fetch(
      "https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=10&q=" + encodeURIComponent("newer_than:7d in:inbox"),
      { headers: { Authorization: `Bearer ${token.access_token}` } }
    );
    const list = await listResponse.json();
    return {
      connected: true,
      email: profile.emailAddress || "",
      recent: Array.isArray(list.messages) ? list.messages.length : 0,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Gmail check failed.";
    return { connected: false, error: message.replace(/postgres(?:ql)?:\/\/\S+/gi, "postgres://redacted").slice(0, 180) };
  } finally {
    await sql.end({ timeout: 2 });
  }
}
