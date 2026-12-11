import { runCycle } from "@/lib/ops/engine";
import { bearer, secretMatches } from "@/lib/ops/policy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function authorized(request: Request) {
  const secret = process.env.CRON_SECRET;
  const header = bearer(request.headers.get("authorization"));
  if (secretMatches(secret, header)) return true;
  const url = new URL(request.url);
  return secretMatches(secret, url.searchParams.get("secret"));
}

export async function GET(request: Request) {
  if (!authorized(request)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const result = await runCycle();
    return Response.json({ ok: true, ...result });
  } catch (error) {
    console.error(error);
    return Response.json({ error: "The operations cycle did not finish." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  return GET(request);
}
