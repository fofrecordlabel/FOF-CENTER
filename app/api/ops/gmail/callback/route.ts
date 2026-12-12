import { finishGmailConnect } from "@/lib/ops/gmail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] || char);
}

function page(title: string, detail: string) {
  const body = `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head><body style="font-family:sans-serif;max-width:36rem;margin:4rem auto;padding:0 1rem"><h1>${escapeHtml(title)}</h1><p>${escapeHtml(detail)}</p></body></html>`;
  return new Response(body, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const error = url.searchParams.get("error");
  if (error) return page("Gmail was not connected", "Google declined the inbox read. Open the connect link again and choose Allow.");
  const code = url.searchParams.get("code")?.trim() || "";
  const state = url.searchParams.get("state")?.trim() || "";
  if (!code || !state) return page("Gmail was not connected", "Google did not return a code. Open the connect link again.");
  try {
    await finishGmailConnect(code, state);
  } catch (caught) {
    console.error(caught);
    const message = caught instanceof Error ? caught.message : "Gmail connect failed.";
    return page("Gmail was not connected", message.slice(0, 180));
  }
  return page("Gmail is connected", "The desk can read the inbox. Drafts stay on the desk, and nothing is sent. You can close this tab.");
}
