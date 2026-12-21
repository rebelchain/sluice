#!/usr/bin/env bash
set -euo pipefail

# Sluice Phase 4B: Live Testnet E2E proof
# 1) price-adapter.get_price() live USDC/USD
# 2) open_exit -> current_price -> fill_exit (1-tx atomic direct settlement)
# 3) open_exit #2 -> SAC clawback -> reconcile_and_trip (Frozen + deficit)
#    -> RED control open_exit rejected -> replenish deficit -> resume_after_reconciliation (Active)

NETWORK="testnet"
ADMIN="sluice-admin"
ISSUER="sluice-issuer"
HOLDER="sluice-holder"
LP="sluice-lp"

DEPLOY_FILE="deployments/testnet.json"
if [ ! -f "$DEPLOY_FILE" ]; then
  echo "ERROR: $DEPLOY_FILE not found. Run scripts/deploy-testnet.sh first." >&2
  exit 1
fi

PRICE_ADAPTER_ID=$(node -e "console.log(JSON.parse(require('fs').readFileSync('$DEPLOY_FILE','utf8')).contracts.priceAdapter)")
SETTLEMENT_ID=$(node -e "console.log(JSON.parse(require('fs').readFileSync('$DEPLOY_FILE','utf8')).contracts.sluiceSettlement)")
MOCK_USDY_SAC=$(node -e "console.log(JSON.parse(require('fs').readFileSync('$DEPLOY_FILE','utf8')).contracts.mockUsdySac)")
USDC_SAC=$(node -e "console.log(JSON.parse(require('fs').readFileSync('$DEPLOY_FILE','utf8')).contracts.usdcSac)")

HOLDER_PUB=$(stellar keys address "$HOLDER")
LP_PUB=$(stellar keys address "$LP")

extract_tx_hash() {
  grep -oE '[0-9a-f]{64}' | tail -n 1 || true
}

run_capture() {
  local out rc
  set +e
  out=$("$@" 2>&1)
  rc=$?
  set -e
  echo "$out"
  if [ "$rc" -ne 0 ]; then
    echo "COMMAND FAILED (exit $rc): $*" >&2
    return "$rc"
  fi
  LAST_OUT="$out"
}

echo "=== Step 1: Live price-adapter.get_price() ==="
PRICE_JSON=$(stellar contract invoke \
  --network "$NETWORK" \
  --source-account "$HOLDER" \
  --send=no \
  --id "$PRICE_ADAPTER_ID" \
  -- get_price)
echo "LIVE_PRICE=$PRICE_JSON"

echo ""
if [ -n "${EXISTING_ORDER1_ID:-}" ] && [ -n "${EXISTING_OPEN1_TX:-}" ]; then
  ORDER1_ID="$EXISTING_ORDER1_ID"
  OPEN1_TX="$EXISTING_OPEN1_TX"
  echo "=== Step 2a: Using existing open_exit #1 ==="
  echo "ORDER1_ID=$ORDER1_ID OPEN1_TX=$OPEN1_TX"
else
  echo "=== Step 2a: open_exit #1 (10 mockUSDY, 3600s) ==="
  run_capture stellar contract invoke \
    --network "$NETWORK" \
    --source-account "$HOLDER" \
    --id "$SETTLEMENT_ID" \
    -- open_exit \
    --seller "$HOLDER_PUB" \
    --rwa_amount 100000000 \
    --duration_secs 3600
  OPEN1_TX=$(echo "$LAST_OUT" | grep -i "Signing transaction" | extract_tx_hash)
  ORDER1_ID=$(echo "$LAST_OUT" | tail -n 1 | tr -d '"')
  echo "ORDER1_ID=$ORDER1_ID OPEN1_TX=$OPEN1_TX"
fi

echo ""
echo "=== Step 2b: current_price(order #1) ==="
QUOTE1_JSON=$(stellar contract invoke \
  --network "$NETWORK" \
  --source-account "$LP" \
  --send=no \
  --id "$SETTLEMENT_ID" \
  -- current_price \
  --order_id "$ORDER1_ID")
echo "QUOTE1=$QUOTE1_JSON"

echo ""
echo "=== Step 2c: fill_exit(order #1) — 1-tx atomic direct settlement ==="
HOLDER_USDC_BEFORE=$(stellar contract invoke --network "$NETWORK" --source-account "$HOLDER" --send=no --id "$USDC_SAC" -- balance --id "$HOLDER_PUB" | tr -d '"')
LP_RWA_BEFORE=$(stellar contract invoke --network "$NETWORK" --source-account "$LP" --send=no --id "$MOCK_USDY_SAC" -- balance --id "$LP_PUB" | tr -d '"')

run_capture stellar contract invoke \
  --network "$NETWORK" \
  --source-account "$LP" \
  --id "$SETTLEMENT_ID" \
  -- fill_exit \
  --order_id "$ORDER1_ID" \
  --taker "$LP_PUB" \
  --max_quote_amount 100000000
FILL1_TX=$(echo "$LAST_OUT" | grep -i "Signing transaction" | extract_tx_hash)

HOLDER_USDC_AFTER=$(stellar contract invoke --network "$NETWORK" --source-account "$HOLDER" --send=no --id "$USDC_SAC" -- balance --id "$HOLDER_PUB" | tr -d '"')
LP_RWA_AFTER=$(stellar contract invoke --network "$NETWORK" --source-account "$LP" --send=no --id "$MOCK_USDY_SAC" -- balance --id "$LP_PUB" | tr -d '"')
echo "FILL1_TX=$FILL1_TX"
echo "Holder USDC: $HOLDER_USDC_BEFORE -> $HOLDER_USDC_AFTER"
echo "LP mockUSDY: $LP_RWA_BEFORE -> $LP_RWA_AFTER"

echo ""
echo "=== Step 3a: open_exit #2 (10 mockUSDY, 3600s) ==="
run_capture stellar contract invoke \
  --network "$NETWORK" \
  --source-account "$HOLDER" \
  --id "$SETTLEMENT_ID" \
  -- open_exit \
  --seller "$HOLDER_PUB" \
  --rwa_amount 100000000 \
  --duration_secs 3600
OPEN2_TX=$(echo "$LAST_OUT" | grep -i "Signing transaction" | extract_tx_hash)
ORDER2_ID=$(echo "$LAST_OUT" | tail -n 1 | tr -d '"')
echo "ORDER2_ID=$ORDER2_ID OPEN2_TX=$OPEN2_TX"

echo ""
echo "=== Step 3b: Issuer SAC clawback(from: settlement, 2 mockUSDY) ==="
run_capture stellar contract invoke \
  --network "$NETWORK" \
  --source-account "$ISSUER" \
  --id "$MOCK_USDY_SAC" \
  -- clawback \
  --from "$SETTLEMENT_ID" \
  --amount 20000000
CLAWBACK_TX=$(echo "$LAST_OUT" | grep -i "Signing transaction" | extract_tx_hash)
echo "CLAWBACK_TX=$CLAWBACK_TX"

echo ""
echo "=== Step 3c: Permissionless reconcile_and_trip() by sluice-lp ==="
run_capture stellar contract invoke \
  --network "$NETWORK" \
  --source-account "$LP" \
  --id "$SETTLEMENT_ID" \
  -- reconcile_and_trip
TRIP_TX=$(echo "$LAST_OUT" | grep -i "Signing transaction" | extract_tx_hash)
echo "TRIP_TX=$TRIP_TX"

echo ""
echo "=== Step 3d: Verify Frozen state + RED control open_exit rejected ==="
FROZEN_STATE=$(stellar contract invoke --network "$NETWORK" --source-account "$LP" --send=no --id "$SETTLEMENT_ID" -- get_protocol_state)
echo "FROZEN_STATE=$FROZEN_STATE"

set +e
RED_OPEN_OUT=$(stellar contract invoke \
  --network "$NETWORK" \
  --source-account "$HOLDER" \
  --id "$SETTLEMENT_ID" \
  -- open_exit \
  --seller "$HOLDER_PUB" \
  --rwa_amount 10000000 \
  --duration_secs 3600 2>&1)
RED_EXIT=$?
set -e
echo "RED_OPEN_EXIT_CODE=$RED_EXIT"
echo "$RED_OPEN_OUT"
if [ "$RED_EXIT" -eq 0 ]; then
  echo "ERROR: open_exit unexpectedly succeeded while Frozen!" >&2
  exit 1
fi

echo ""
echo "=== Step 3e: Issuer replenishes 2 mockUSDY deficit via SAC mint ==="
run_capture stellar contract invoke \
  --network "$NETWORK" \
  --source-account "$ISSUER" \
  --id "$MOCK_USDY_SAC" \
  -- mint \
  --to "$SETTLEMENT_ID" \
  --amount 20000000
REPLENISH_TX=$(echo "$LAST_OUT" | grep -i "Signing transaction" | extract_tx_hash)
echo "REPLENISH_TX=$REPLENISH_TX"

echo ""
echo "=== Step 3f: Admin resume_after_reconciliation() ==="
run_capture stellar contract invoke \
  --network "$NETWORK" \
  --source-account "$ADMIN" \
  --id "$SETTLEMENT_ID" \
  -- resume_after_reconciliation
RESUME_TX=$(echo "$LAST_OUT" | grep -i "Signing transaction" | extract_tx_hash)
echo "RESUME_TX=$RESUME_TX"

RESUMED_STATE=$(stellar contract invoke --network "$NETWORK" --source-account "$ADMIN" --send=no --id "$SETTLEMENT_ID" -- get_protocol_state)
echo "RESUMED_STATE=$RESUMED_STATE"

# Record E2E verification tx hashes into deployments/testnet.json
node -e "
const fs = require('fs');
const data = JSON.parse(fs.readFileSync('$DEPLOY_FILE', 'utf8'));
data.e2eVerification = {
  verifiedAt: new Date().toISOString(),
  order1Id: Number('$ORDER1_ID'),
  order2Id: Number('$ORDER2_ID'),
  txHashes: {
    openExit1: '$OPEN1_TX',
    fillExit1: '$FILL1_TX',
    openExit2: '$OPEN2_TX',
    sacClawback: '$CLAWBACK_TX',
    reconcileAndTrip: '$TRIP_TX',
    replenishDeficit: '$REPLENISH_TX',
    resumeAfterReconciliation: '$RESUME_TX'
  },
  redControlFrozenRejected: true
};
fs.writeFileSync('$DEPLOY_FILE', JSON.stringify(data, null, 2) + '\n');
"
echo "Updated $DEPLOY_FILE with live E2E tx hashes."
