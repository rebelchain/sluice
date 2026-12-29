import { DEMO_MODE } from "@/demo/seed";
import { readExitBoardSnapshot } from "@/lib/stellar";
import { JudgeTourClient } from "@/components/JudgeTourClient";

export const dynamic = "force-dynamic";

export default async function JudgeTourPage() {
  // The demo reading is ready at once, so it is rendered whole.
  if (DEMO_MODE) return <JudgeTourClient initialSnapshot={await readExitBoardSnapshot(6500)} />;
  // Testnet is not waited for: the page is sent first and the reading follows it.
  return <JudgeTourClient pending={readExitBoardSnapshot(6500)} />;
}
