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

async function mint(sql, name) {
  const created = randomBytes(32).toString("hex");
  await sql`
    INSERT INTO public.ops_settings (name, value)
    VALUES (${name}, ${created})
    ON CONFLICT (name) DO NOTHING
  `;
  const rows = await sql`SELECT value FROM public.ops_settings WHERE name = ${name}`;
  return rows[0]?.value || "";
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
    await sql.unsafe(`CREATE TABLE IF NOT EXISTS public.ops_settings (name text PRIMARY KEY, value text NOT NULL)`);
    await sql.unsafe(`ALTER TABLE public.ops_settings ENABLE ROW LEVEL SECURITY`);
    const secret = await mint(sql, "cron_secret");
    await mint(sql, "n8n_webhook_secret");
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
