import type { ProtocolStatusLabel } from "@/lib/stellar";

export type ReserveStanding = "verified" | "mismatch" | "frozen";

/**
 * The one rule for what /, /app, /judge and /stats may claim about the reserves: verified, and
 * green, only while the protocol is Active and the vault holds at least what it owes.
 */
export function reserveStatus(state: {
  status: ProtocolStatusLabel;
  actualRwaBalance: string;
  recordedRwaBalance: string;
}): { standing: ReserveStanding; variant: "active" | "mismatch" | "frozen"; label: string; color: string } {
  if (state.status === "Frozen") {
    return { standing: "frozen", variant: "frozen", label: "Protocol Frozen", color: "var(--status-frozen)" };
  }
  if (BigInt(state.actualRwaBalance) < BigInt(state.recordedRwaBalance)) {
    return { standing: "mismatch", variant: "mismatch", label: "Reserve Mismatch", color: "var(--status-frozen)" };
  }
  return { standing: "verified", variant: "active", label: "Active — Reserves Verified", color: "var(--status-active)" };
}
