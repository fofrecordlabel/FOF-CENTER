import { runOpsCycle } from "../lib/ops-kick.mjs";

export default async function opsCycle() {
  const result = await runOpsCycle();
  return new Response(result.body, { status: result.status });
}

export const config = {
  schedule: "15 */3 * * *",
};
