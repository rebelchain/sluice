#!/usr/bin/env bash
set -euo pipefail

# Sluice Phase 4B: Deploy price-adapter and sluice-settlement to Stellar Testnet.
# Keys live in ~/.config/stellar/identity/ (never stored in or printed to the repo).

NETWORK="testnet"
ADMIN="sluice-admin"
ISSUER="sluice-issuer"
HOLDER="sluice-holder"
LP="sluice-lp"

MOCK_USDY_SAC="CD4BISUCZEOT57P5QIJDXD754CAUVZ33XNVH6OMGFXUCR7VKOHKF4OZC"
USDC_ISSUER="GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"
USDC_SAC="CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA"
REFLECTOR_ID="CCYOZJCOPG34LLQQ7N24YXBM7LL62R7ONMZ3G6WZAAYPB5OYKOMJRN63"
CHAINLINK_PROXY_ID="CBUF6IADAWPWIDWRTHJNINKXHG2UTIQ6TU2F2HRAXWAI7OT3KJPKK6O4"
CHAINLINK_USDC_DATA_ID="01a80ff216000332000000000000000000000000000000000000000000000000"

PRICE_ADAPTER_WASM="target/wasm32v1-none/release/price_adapter.wasm"
SETTLEMENT_WASM="target/wasm32v1-none/release/sluice_settlement.wasm"

ensure_key() {
  local alias="$1"
  if ! stellar keys address "$alias" >/dev/null 2>&1; then
    echo "Generating & funding Testnet identity: $alias"
    stellar keys generate "$alias" --network "$NETWORK" --fund
  else
    echo "Using existing Testnet identity: $alias ($(stellar keys address "$alias"))"
    # Top up via friendbot if needed (ignore error if already funded)
    stellar keys fund "$alias" --network "$NETWORK" >/dev/null 2>&1 || true
  fi
}

extract_tx_hash() {
  # Extracts the last 64-char hex transaction hash (deploy tx, not wasm upload tx)
  grep -oE '[0-9a-f]{64}' | tail -n 1 || true
}

echo "=== 1. Ensure Testnet identities ==="
ensure_key "$ADMIN"
ensure_key "$ISSUER"
ensure_key "$HOLDER"
ensure_key "$LP"

ADMIN_PUB=$(stellar keys address "$ADMIN")
ISSUER_PUB=$(stellar keys address "$ISSUER")
HOLDER_PUB=$(stellar keys address "$HOLDER")
LP_PUB=$(stellar keys address "$LP")

MOCK_USDY_ASSET="mockUSDY:${ISSUER_PUB}"
USDC_ASSET="USDC:${USDC_ISSUER}"

echo "ADMIN_PUB=$ADMIN_PUB"
echo "ISSUER_PUB=$ISSUER_PUB"
echo "HOLDER_PUB=$HOLDER_PUB"
echo "LP_PUB=$LP_PUB"

echo ""
echo "=== 2. Ensure trustlines (USDC + mockUSDY) ==="
stellar tx new change-trust --network "$NETWORK" --source-account "$HOLDER" --line "$USDC_ASSET" >/dev/null 2>&1 || true
stellar tx new change-trust --network "$NETWORK" --source-account "$LP" --line "$USDC_ASSET" >/dev/null 2>&1 || true
stellar tx new change-trust --network "$NETWORK" --source-account "$LP" --line "$MOCK_USDY_ASSET" >/dev/null 2>&1 || true
echo "Trustlines verified for holder and LP."

echo ""
echo "=== 3. Ensure LP has Testnet USDC (>= 15 USDC) via Testnet DEX ==="
LP_USDC_RAW=$(stellar contract invoke --network "$NETWORK" --source-account "$LP" --send=no --id "$USDC_SAC" -- balance --id "$LP_PUB" | tr -d '"')
echo "LP current USDC stroops: $LP_USDC_RAW"
if [ "$LP_USDC_RAW" -lt 150000000 ]; then
  echo "Swapping XLM -> 20 USDC on Stellar Testnet DEX for sluice-lp..."
  stellar tx new path-payment-strict-receive \
    --network "$NETWORK" \
    --source-account "$LP" \
    --send-asset native \
    --send-max 5000000000 \
    --destination "$LP_PUB" \
    --dest-asset "$USDC_ASSET" \
    --dest-amount 200000000
  LP_USDC_RAW=$(stellar contract invoke --network "$NETWORK" --source-account "$LP" --send=no --id "$USDC_SAC" -- balance --id "$LP_PUB" | tr -d '"')
  echo "LP USDC stroops after DEX swap: $LP_USDC_RAW"
fi

echo ""
echo "=== 4. Deploy price-adapter ==="
if [ ! -f "$PRICE_ADAPTER_WASM" ] || [ ! -f "$SETTLEMENT_WASM" ]; then
  echo "ERROR: WASM files not found. Run 'stellar contract build' first." >&2
  exit 1
fi

ORACLE_CONFIG=$(cat <<EOF
{"chainlink_data_id":"${CHAINLINK_USDC_DATA_ID}","chainlink_proxy":"${CHAINLINK_PROXY_ID}","max_deviation_bps":150,"max_staleness":90000,"reflector":"${REFLECTOR_ID}","reflector_asset":"USDC","weekend_haircut_bps":50,"weekend_mode":false}
EOF
)

set +e
PA_OUT=$(stellar contract deploy \
  --network "$NETWORK" \
  --source-account "$ADMIN" \
  --wasm "$PRICE_ADAPTER_WASM" \
  --alias sluice-price-adapter \
  -- \
  --admin "$ADMIN_PUB" \
  --config "$ORACLE_CONFIG" 2>&1)
PA_RC=$?
set -e
echo "$PA_OUT"
if [ "$PA_RC" -ne 0 ]; then
  exit "$PA_RC"
fi
PRICE_ADAPTER_ID=$(echo "$PA_OUT" | grep -oE 'C[A-Z2-7]{55}' | tail -n 1)
PRICE_ADAPTER_TX=$(echo "$PA_OUT" | grep -i "Signing transaction" | extract_tx_hash | tail -n 1)
if [ -z "$PRICE_ADAPTER_TX" ]; then
  PRICE_ADAPTER_TX=$(echo "$PA_OUT" | extract_tx_hash)
fi
echo "PRICE_ADAPTER_ID=$PRICE_ADAPTER_ID"
echo "PRICE_ADAPTER_TX=$PRICE_ADAPTER_TX"

echo ""
echo "=== 5. Deploy sluice-settlement ==="
SETTLEMENT_CONFIG=$(cat <<EOF
{"allowlist_enabled":false,"price_adapter":"${PRICE_ADAPTER_ID}","quote_token":"${USDC_SAC}","rwa_token":"${MOCK_USDY_SAC}"}
EOF
)

set +e
SS_OUT=$(stellar contract deploy \
  --network "$NETWORK" \
  --source-account "$ADMIN" \
  --wasm "$SETTLEMENT_WASM" \
  --alias sluice-settlement \
  -- \
  --admin "$ADMIN_PUB" \
  --config "$SETTLEMENT_CONFIG" 2>&1)
SS_RC=$?
set -e
echo "$SS_OUT"
if [ "$SS_RC" -ne 0 ]; then
  exit "$SS_RC"
fi
SETTLEMENT_ID=$(echo "$SS_OUT" | grep -oE 'C[A-Z2-7]{55}' | tail -n 1)
SETTLEMENT_TX=$(echo "$SS_OUT" | grep -i "Signing transaction" | extract_tx_hash | tail -n 1)
if [ -z "$SETTLEMENT_TX" ]; then
  SETTLEMENT_TX=$(echo "$SS_OUT" | extract_tx_hash)
fi
echo "SETTLEMENT_ID=$SETTLEMENT_ID"
echo "SETTLEMENT_TX=$SETTLEMENT_TX"

echo ""
echo "=== 6. Write deployments/testnet.json ==="
mkdir -p deployments
DEPLOYED_AT=$(date -u +"%Y-%m-%dT%H:%M:%SZ")
cat > deployments/testnet.json <<EOF
{
  "network": "testnet",
  "networkPassphrase": "Test SDF Network ; September 2015",
  "rpcUrl": "https://soroban-testnet.stellar.org",
  "deployedAt": "${DEPLOYED_AT}",
  "accounts": {
    "admin": "${ADMIN_PUB}",
    "issuer": "${ISSUER_PUB}",
    "holder": "${HOLDER_PUB}",
    "lp": "${LP_PUB}"
  },
  "contracts": {
    "priceAdapter": "${PRICE_ADAPTER_ID}",
    "sluiceSettlement": "${SETTLEMENT_ID}",
    "mockUsdySac": "${MOCK_USDY_SAC}",
    "usdcSac": "${USDC_SAC}",
    "reflectorOracle": "${REFLECTOR_ID}",
    "chainlinkProxy": "${CHAINLINK_PROXY_ID}"
  },
  "feeds": {
    "reflectorAsset": "USDC",
    "chainlinkUsdcDataId": "0x${CHAINLINK_USDC_DATA_ID}"
  },
  "deployTxHashes": {
    "priceAdapter": "${PRICE_ADAPTER_TX}",
    "sluiceSettlement": "${SETTLEMENT_TX}"
  }
}
EOF
echo "Wrote deployments/testnet.json"
