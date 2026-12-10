import { syncAllArtistListeners } from "@/lib/listeners-sync";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function authorized(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const header = request.headers.get("authorization") || "";
  if (header === `Bearer ${secret}`) return true;
  const url = new URL(request.url);
  return url.searchParams.get("secret") === secret;
}

export async function GET(request: Request) {
  if (!authorized(request)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const result = await syncAllArtistListeners();
    if (!result.ok) return Response.json(result, { status: 500 });
    return Response.json({
      ok: true,
      pulled: result.results.filter((row) => row.ok).length,
      failed: result.results.filter((row) => !row.ok).length,
      results: result.results,
    });
  } catch (error) {
    console.error(error);
    return Response.json({ error: "Could not sync listeners." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  return GET(request);
}
