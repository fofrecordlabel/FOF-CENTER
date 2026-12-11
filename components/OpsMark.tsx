import { Pill } from "@/components/ui";
import { laneLabel } from "@/lib/ops/policy";

export function LanePill({ lane }: { lane: string }) {
  const tone = lane === "green" ? "good" : lane === "yellow" ? "high" : lane === "red" ? "down" : "mute";
  return <Pill tone={tone}>{laneLabel(lane)}</Pill>;
}

export function RiskPill({ risk }: { risk: string }) {
  const tone = risk === "high" ? "down" : risk === "watch" ? "high" : "good";
  const label = risk === "high" ? "High risk" : risk === "watch" ? "Watch" : "Clear";
  return <Pill tone={tone}>{label}</Pill>;
}
