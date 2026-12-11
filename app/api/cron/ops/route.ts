import { runCycle } from "@/lib/ops/engine";
import { CRON_SETTING, matchesHostSecret, presentedSecret } from "@/lib/ops/host-secrets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function publicError(error: unknown) {
  const message = error instanceof Error ? error.message : "The operations cycle did not finish.";
  return message.replace(/postgres(?:ql)?:\/\/\S+/gi, "postgres://redacted").slice(0, 180);
}

export async function GET(request: Request) {
  try {
    const given = presentedSecret(request);
    if (!(await matchesHostSecret(process.env.CRON_SECRET, CRON_SETTING, given))) {
      return Response.json({ error: "Unauthorized" }, { status: 401 });
    }
    const result = await runCycle();
    return Response.json({ ok: true, ...result });
  } catch (error) {
    console.error(error);
    return Response.json({ error: publicError(error) }, { status: 500 });
  }
}

export async function POST(request: Request) {
  return GET(request);
}
