import { readExitBoardSnapshot } from "@/lib/stellar";
import { JudgeTourClient } from "@/components/JudgeTourClient";

export const dynamic = "force-dynamic";

export default async function JudgeTourPage() {
  const snapshot = await readExitBoardSnapshot(6500);
  return <JudgeTourClient initialSnapshot={snapshot} />;
}
