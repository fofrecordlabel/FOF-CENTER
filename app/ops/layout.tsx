import { connection } from "next/server";
import { OpsNav } from "@/components/OpsNav";
import { Banner, PageHeader } from "@/components/ui";
import { readyOps } from "@/lib/ops/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function OpsLayout({ children }: { children: React.ReactNode }) {
  await connection();
  try {
    await readyOps();
  } catch (error) {
    console.error(error);
    return (
      <>
        <PageHeader
          kicker="Operations"
          title="Command"
          lede="The operations tables are not available yet. The label desk underneath is unchanged."
        />
        <Banner message="The desk database needs to accept the operations tables before this section can open." />
      </>
    );
  }
  return (
    <>
      <OpsNav />
      {children}
    </>
  );
}
