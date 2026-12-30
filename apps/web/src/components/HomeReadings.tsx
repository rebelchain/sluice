// The parts of the home page that need a reading from Testnet. The page starts one read and hands
// the promise to each of them; until it settles, their place holds a waiting text with no figure.
import Link from "next/link";
import { Suspense } from "react";
import { SIMULATED_LABEL } from "@/demo/seed";
import { formatStroops, formatUsdFromStroops } from "@/lib/format";
import { reserveStatus } from "@/lib/reserve";
import type { ExitBoardSnapshot } from "@/lib/stellar";
import { formatGap } from "./gap";
import { StatusBadge } from "./StatusBadge";

type Reading = { snapshot: Promise<ExitBoardSnapshot> };
type Feed = "reflectorPrice" | "chainlinkPrice";

async function SourcePriceValue({ snapshot, feed }: Reading & { feed: Feed }) {
  const raw = (await snapshot).oraclePrice?.[feed];
  return raw ? formatUsdFromStroops(raw, 5) : "Unavailable";
}

export function SourcePrice(props: Reading & { feed: Feed }) {
  return (
    <Suspense fallback="…">
      <SourcePriceValue {...props} />
    </Suspense>
  );
}

async function DriftLimitText({ snapshot }: Reading) {
  const maxDriftPct = ((await snapshot).oracleConfig?.maxDeviationBps ?? 150) / 100;
  return `Quotes stop if they drift more than ${maxDriftPct}% apart.`;
}

export function DriftLimit(props: Reading) {
  return (
    <Suspense fallback="Quotes stop if the two drift too far apart.">
      <DriftLimitText {...props} />
    </Suspense>
  );
}

async function OracleReferenceValue({ snapshot }: Reading) {
  const { oraclePrice, dataSource } = await snapshot;
  const cached = dataSource === "simulated" || oraclePrice === null;
  return (
    <>
      <span
        data-testid="home-oracle-ref"
        data-demo={cached ? "simulated" : undefined}
        className="tabular-nums font-mono text-[12px]"
      >
        Ref {oraclePrice ? formatUsdFromStroops(oraclePrice.price, 5) : "$0.99990"} ·{" "}
        {oraclePrice ? formatGap(oraclePrice.deviationBps) : "0 bps"}
      </span>
      {cached && <StatusBadge variant="degraded" label={SIMULATED_LABEL} />}
    </>
  );
}

export function OracleReference(props: Reading) {
  return (
    <Suspense fallback={<span className="font-mono text-[12px]">Reading prices…</span>}>
      <OracleReferenceValue {...props} />
    </Suspense>
  );
}

async function VaultStatusValue({ snapshot }: Reading) {
  const { protocolState, dataSource } = await snapshot;
  const reserves = reserveStatus(protocolState);
  const cached = dataSource === "simulated";
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <StatusBadge testId="home-protocol-status" simulated={cached} variant={reserves.variant} label={reserves.label} />
        {cached && <StatusBadge variant="degraded" label={SIMULATED_LABEL} />}
      </div>
      <p data-demo={cached ? "simulated" : undefined} className="tabular-nums mt-2 text-[16px]">
        {cached ? "Last known values: the vault holds " : "Right now the vault holds "}
        <strong className="font-semibold">{formatStroops(protocolState.actualRwaBalance, 2)}</strong>
        {" and owes "}
        <strong className="font-semibold">{formatStroops(protocolState.recordedRwaBalance, 2)}</strong>
        {" mockUSDY. "}
        <Link href="/stats" className="py-[13px] underline underline-offset-[3px]">
          Check the reserves
        </Link>
      </p>
    </>
  );
}

export function VaultStatus(props: Reading) {
  return (
    // The box keeps its height, so nothing below moves when the figures arrive.
    <div className="sl-vault-reading mt-[22px]" data-reveal="rise">
      <Suspense fallback={<p className="text-[16px]">Reading the vault on Stellar Testnet…</p>}>
        <VaultStatusValue {...props} />
      </Suspense>
    </div>
  );
}
