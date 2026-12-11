import { randomBytes } from "node:crypto";
import { bearer, secretMatches } from "@/lib/ops/policy";
import { getSetting, insertSettingIfMissing } from "@/lib/ops/store";

export const CRON_SETTING = "cron_secret";
export const N8N_SETTING = "n8n_webhook_secret";

async function mint(name: string) {
  const current = (await getSetting(name))?.trim();
  if (current) return current;
  const created = randomBytes(32).toString("hex");
  return ((await insertSettingIfMissing(name, created)) || created).trim();
}

export async function ensureHostSecrets() {
  const cron = await mint(CRON_SETTING);
  const n8n = await mint(N8N_SETTING);
  return { cron, n8n };
}

export async function matchesHostSecret(envValue: string | undefined, setting: string, given: string | null) {
  if (!given?.trim()) return false;
  if (secretMatches(envValue, given)) return true;
  const stored = (await getSetting(setting))?.trim();
  return secretMatches(stored, given);
}

export function presentedSecret(request: Request) {
  const header = bearer(request.headers.get("authorization"));
  if (header) return header;
  return new URL(request.url).searchParams.get("secret");
}
