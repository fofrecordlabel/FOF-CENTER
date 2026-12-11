import { lookup } from "node:dns/promises";
import tls from "node:tls";
import { fingerprint } from "@/lib/ops/intel";
import { allowedSiteUrl, isPrivateAddress } from "@/lib/ops/policy";
import { createApproval, listSites, logEvent, saveCheck } from "@/lib/ops/store";
import { deskParts } from "@/lib/ops/time";

type CheckResult = {
  ok: number;
  httpStatus: number | null;
  sslDays: number | null;
  latencyMs: number | null;
  detail: string;
  problems: string[];
};

async function publicHost(host: string) {
  const records = await lookup(host, { all: true });
  if (!records.length) return false;
  return records.every((record) => !isPrivateAddress(record.address));
}

async function readCertificate(host: string) {
  return new Promise<{ days: number | null; mismatch: boolean }>((resolve) => {
    const finish = (days: number | null, mismatch: boolean) => resolve({ days, mismatch });
    const socket = tls.connect({ host, port: 443, servername: host, timeout: 8000, rejectUnauthorized: false }, () => {
      const cert = socket.getPeerCertificate();
      const mismatch = !socket.authorized;
      socket.end();
      if (!cert?.valid_to) {
        finish(null, mismatch);
        return;
      }
      const expires = new Date(cert.valid_to);
      if (Number.isNaN(expires.getTime())) {
        finish(null, mismatch);
        return;
      }
      finish(Math.floor((expires.getTime() - Date.now()) / 86_400_000), mismatch);
    });
    socket.on("error", () => finish(null, false));
    socket.on("timeout", () => {
      socket.destroy();
      finish(null, false);
    });
  });
}

function sameSite(link: URL, page: URL) {
  return link.hostname.replace(/^www\./, "") === page.hostname.replace(/^www\./, "");
}

async function linkStatus(url: string) {
  const head = await fetch(url, { method: "HEAD", redirect: "follow", signal: AbortSignal.timeout(6000) });
  if (head.status !== 405 && head.status !== 501) return head.status;
  const get = await fetch(url, { method: "GET", redirect: "follow", signal: AbortSignal.timeout(6000) });
  await get.body?.cancel().catch(() => undefined);
  return get.status;
}

async function netlifyNote(url: string) {
  const token = process.env.NETLIFY_AUTH_TOKEN?.trim();
  if (!token) return null;
  try {
    const response = await fetch("https://api.netlify.com/api/v1/sites", {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return "Netlify status could not be read.";
    const sites = (await response.json()) as Array<{ url?: string; ssl_url?: string; state?: string; name?: string }>;
    const host = new URL(url).hostname.replace(/^www\./, "");
    const site = sites.find((item) => `${item.ssl_url || ""} ${item.url || ""} ${item.name || ""}`.includes(host.split(".")[0]));
    if (!site) return null;
    return `Netlify state: ${site.state || "unknown"}.`;
  } catch {
    return "Netlify status could not be read.";
  }
}

export async function inspectSite(rawUrl: string): Promise<CheckResult> {
  const problems: string[] = [];
  const notes: string[] = [];
  const safe = allowedSiteUrl(rawUrl);
  if (!safe) {
    return { ok: 0, httpStatus: null, sslDays: null, latencyMs: null, detail: "The address is not a public site.", problems: ["The address is not a public site."] };
  }
  const url = new URL(safe);
  let addressesOk = false;
  try {
    addressesOk = await publicHost(url.hostname);
  } catch {
    addressesOk = false;
  }
  if (!addressesOk) problems.push("No public DNS address.");

  let sslDays: number | null = null;
  let certificateBlocked = false;
  if (url.protocol === "https:") {
    const certificate = await readCertificate(url.hostname);
    sslDays = certificate.days;
    if (certificate.mismatch) {
      certificateBlocked = true;
      problems.push("Certificate name does not match the host.");
    } else if (sslDays == null) problems.push("The certificate could not be read.");
    else if (sslDays < 21) problems.push(`Certificate expires in ${sslDays} days.`);
  } else {
    problems.push("Saved address is HTTP.");
  }

  let httpStatus: number | null = null;
  let latencyMs: number | null = null;
  let html = "";
  let finalUrl = safe;
  if (addressesOk && !certificateBlocked) {
    const started = Date.now();
    try {
      const response = await fetch(safe, {
        redirect: "follow",
        signal: AbortSignal.timeout(10000),
        headers: { "User-Agent": "FOF-Records-Desk/1.0" },
      });
      latencyMs = Date.now() - started;
      httpStatus = response.status;
      finalUrl = response.url || safe;
      html = (await response.text()).slice(0, 200_000);
      if (response.status >= 400) problems.push(`Homepage returned ${response.status}.`);
    } catch {
      problems.push("Homepage did not respond.");
    }
  } else if (certificateBlocked) {
    notes.push("Homepage content stays unread until the certificate matches the host.");
  }

  if (html) {
    if (!/<form[\s>]/i.test(html) && !/mailto:/i.test(html)) notes.push("No contact form or mailto link on the homepage.");
    const page = new URL(finalUrl);
    const hrefs = [...html.matchAll(/href\s*=\s*["']([^"']+)["']/gi)].map((match) => match[1]);
    const seen = new Set<string>();
    const broken: string[] = [];
    for (const href of hrefs) {
      if (broken.length >= 5 || seen.size >= 8) break;
      if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:") || href.startsWith("javascript:")) continue;
      let link: URL;
      try {
        link = new URL(href, page);
      } catch {
        continue;
      }
      if (!sameSite(link, page) || (link.protocol !== "http:" && link.protocol !== "https:")) continue;
      const key = link.origin + link.pathname;
      if (seen.has(key) || key === page.origin + page.pathname) continue;
      seen.add(key);
      try {
        const status = await linkStatus(link.toString());
        if (status >= 400) broken.push(`${link.pathname} (${status})`);
      } catch {
        broken.push(`${link.pathname} (no response)`);
      }
    }
    if (broken.length) problems.push(`Broken links: ${broken.join(", ")}`);
  }

  const netlify = await netlifyNote(safe);
  if (netlify) {
    if (/state:\s*(?!current\b|unknown\b)\S+/i.test(netlify)) problems.push(netlify);
    else notes.push(netlify);
  }

  const detail = [...problems, ...notes].join(" ") || "Homepage, DNS, and certificate look healthy.";
  return { ok: problems.length ? 0 : 1, httpStatus, sslDays, latencyMs, detail, problems };
}

export async function checkAllSites() {
  const sites = (await listSites()).filter((site) => site.paused !== 1).slice(0, 15);
  const bucket = deskParts().bucket;
  let unhealthy = 0;
  for (const site of sites) {
    const result = await inspectSite(site.url);
    await saveCheck({
      siteId: site.id,
      bucket,
      ok: result.ok,
      httpStatus: result.httpStatus,
      sslDays: result.sslDays,
      latencyMs: result.latencyMs,
      detail: result.detail,
    });
    if (result.ok) {
      await logEvent({
        agentId: "ag_website",
        lane: "green",
        level: "info",
        message: `${site.name} responded.`,
        detail: result.detail,
        sourceKey: `site-ok:${site.id}:${bucket}`,
      });
      continue;
    }
    unhealthy += 1;
    const note = `${site.name} needs a look. ${result.problems.join(" ")} Recheck after the fix. Domain and DNS settings stay unchanged.`;
    await createApproval({
      agentId: "ag_website",
      lane: "yellow",
      handler: "note_fix",
      title: `${site.name} check failed`,
      detail: note,
      payload: { site_id: site.id, note },
      sourceKey: `site-fix:${site.id}:${deskParts().day}:${fingerprint(result.problems)}`,
    });
    await logEvent({
      agentId: "ag_website",
      lane: "yellow",
      level: "warn",
      message: `${site.name} needs a decision.`,
      detail: result.detail,
      sourceKey: `site-warn:${site.id}:${bucket}`,
    });
  }
  if (!sites.length) return "No websites are set to check.";
  return unhealthy ? `${unhealthy} of ${sites.length} sites need a look.` : `${sites.length} sites responded.`;
}
