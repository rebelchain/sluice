import { readExitBoardSnapshot } from "@/lib/stellar";
import { StatsClient } from "@/components/StatsClient";

export const dynamic = "force-dynamic";

export default async function StatsPage() {
  const snapshot = await readExitBoardSnapshot(6500);
  return <StatsClient initialSnapshot={snapshot} />;
}
