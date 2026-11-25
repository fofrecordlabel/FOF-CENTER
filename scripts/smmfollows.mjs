import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const ENDPOINT = "https://smmfollows.com/api/v2";

function loadEnv() {
  const path = resolve(process.cwd(), ".env.local");
  let text = "";
  try {
    text = readFileSync(path, "utf8");
  } catch {
    return;
  }
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const name = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (process.env[name] === undefined) process.env[name] = value;
  }
}

function isError(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value) && "error" in value;
}

async function smm(action, params = {}) {
  const key = process.env.SMMFOLLOWS_API_KEY;
  if (!key) throw new Error("SMMFOLLOWS_API_KEY is not set in .env.local.");
  const body = new URLSearchParams();
  body.set("key", key);
  body.set("action", action);
  for (const [name, value] of Object.entries(params)) {
    if (value === undefined || value === "") continue;
    body.set(name, String(value));
  }
  const response = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const text = await response.text();
  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    throw new Error(`SMMFollows returned a non-JSON response (${response.status}).`);
  }
  if (!response.ok) throw new Error(isError(data) ? String(data.error) : `SMMFollows request failed (${response.status}).`);
  if (isError(data)) throw new Error(String(data.error));
  return data;
}

function flag(name) {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) return undefined;
  return process.argv[index + 1];
}

function usage() {
  console.log(`Usage:
  node scripts/smmfollows.mjs balance
  node scripts/smmfollows.mjs services [--search text]
  node scripts/smmfollows.mjs status <orderId>
  node scripts/smmfollows.mjs status <id,id,id>
  node scripts/smmfollows.mjs cancel <id,id>
  node scripts/smmfollows.mjs refill <orderId>
  node scripts/smmfollows.mjs refill-status <refillId>
  node scripts/smmfollows.mjs add --service <id> --link <url> --quantity <n> [--runs <n> --interval <minutes>]`);
}

async function main() {
  loadEnv();
  const [command, arg] = process.argv.slice(2);
  if (!command || command === "help") {
    usage();
    return;
  }
  if (command === "balance") {
    console.log(JSON.stringify(await smm("balance"), null, 2));
    return;
  }
  if (command === "services") {
    const query = (flag("search") || "").toLowerCase();
    const rows = await smm("services");
    const matched = query
      ? rows.filter((row) => `${row.service} ${row.name} ${row.category} ${row.type}`.toLowerCase().includes(query))
      : rows;
    console.log(JSON.stringify(matched, null, 2));
    console.error(`${matched.length} service${matched.length === 1 ? "" : "s"}`);
    return;
  }
  if (command === "status") {
    if (!arg) throw new Error("Pass an order id, or several ids separated by commas.");
    const payload = arg.includes(",") ? { orders: arg } : { order: arg };
    console.log(JSON.stringify(await smm("status", payload), null, 2));
    return;
  }
  if (command === "cancel") {
    if (!arg) throw new Error("Pass order ids separated by commas.");
    console.log(JSON.stringify(await smm("cancel", { orders: arg }), null, 2));
    return;
  }
  if (command === "refill") {
    if (!arg) throw new Error("Pass an order id, or several ids separated by commas.");
    const payload = arg.includes(",") ? { orders: arg } : { order: arg };
    console.log(JSON.stringify(await smm("refill", payload), null, 2));
    return;
  }
  if (command === "refill-status") {
    if (!arg) throw new Error("Pass a refill id, or several ids separated by commas.");
    const payload = arg.includes(",") ? { refills: arg } : { refill: arg };
    console.log(JSON.stringify(await smm("refill_status", payload), null, 2));
    return;
  }
  if (command === "add") {
    const service = flag("service");
    const link = flag("link");
    const quantity = flag("quantity");
    if (!service || !link || !quantity) throw new Error("add needs --service, --link, and --quantity.");
    console.log(
      JSON.stringify(
        await smm("add", {
          service,
          link,
          quantity,
          runs: flag("runs"),
          interval: flag("interval"),
          comments: flag("comments"),
          username: flag("username"),
        }),
        null,
        2,
      ),
    );
    return;
  }
  throw new Error(`Unknown command: ${command}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
