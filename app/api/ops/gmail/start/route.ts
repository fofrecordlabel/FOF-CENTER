import { beginGmailConnect } from "@/lib/ops/gmail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const url = await beginGmailConnect();
    if (!url) {
      return Response.json({ error: "The Gmail client is not stored on this site yet." }, { status: 503 });
    }
    return Response.redirect(url, 302);
  } catch (error) {
    console.error(error);
    const message = error instanceof Error ? error.message : "Gmail connect failed.";
    return Response.json({ error: message.slice(0, 180) }, { status: 500 });
  }
}
