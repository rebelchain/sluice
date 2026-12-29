import { DEMO_MODE } from "@/demo/seed";
import { readExitBoardSnapshot } from "@/lib/stellar";
import { StatsClient } from "@/components/StatsClient";

export const dynamic = "force-dynamic";

export default async function StatsPage() {
  // The demo reading is ready at once, so it is rendered whole.
  if (DEMO_MODE) return <StatsClient initialSnapshot={await readExitBoardSnapshot(6500)} />;
  // Testnet is not waited for: the page is sent first and the reading follows it.
  return <StatsClient pending={readExitBoardSnapshot(6500)} />;
}
