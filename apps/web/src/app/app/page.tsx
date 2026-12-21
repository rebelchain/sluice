import { readExitBoardSnapshot } from "@/lib/stellar";
import { ExitBoardClient } from "@/components/ExitBoardClient";

export const dynamic = "force-dynamic";

export default async function ExitDeskPage() {
  const snapshot = await readExitBoardSnapshot(6500);
  return <ExitBoardClient initialSnapshot={snapshot} />;
}
