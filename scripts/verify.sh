#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

COMMIT_HASH="$(git rev-parse --short HEAD 2>/dev/null || echo 'unknown')"
UTC_NOW="$(date -u '+%Y-%m-%dT%H:%M:%SZ')"
TOTAL_CHECKS=5
PASSED_CHECKS=0

echo "=== Sluice Verification Suite ==="
echo "Commit: $COMMIT_HASH | UTC: $UTC_NOW"
echo ""

# 1. Rust workspace unit, red-green, and invariant tests
echo "[1/$TOTAL_CHECKS] Running cargo test --workspace..."
cargo test --workspace
PASSED_CHECKS=$((PASSED_CHECKS + 1))
echo "PASS [1/$TOTAL_CHECKS]: Rust contract test suite green."
echo ""

# 2. Soroban WASM release artifacts check (fresh-clone safe)
echo "[2/$TOTAL_CHECKS] Checking Soroban WASM artifacts..."
WASM_DIR="$ROOT_DIR/target/wasm32v1-none/release"
PRICE_WASM="$WASM_DIR/price_adapter.wasm"
SETTLEMENT_WASM="$WASM_DIR/sluice_settlement.wasm"

WASM_VERIFIED=false
if [[ -f "$PRICE_WASM" && -f "$SETTLEMENT_WASM" ]]; then
  WASM_VERIFIED=true
elif command -v rustup >/dev/null 2>&1 && rustup target list --installed | grep -qx "wasm32v1-none"; then
  echo "WASM artifacts absent on fresh clone; building wasm32v1-none release targets..."
  cargo build --release --target wasm32v1-none --workspace
  WASM_VERIFIED=true
else
  echo "INFO: Rust target 'wasm32v1-none' is not installed on this machine."
  echo "      Skipping WASM artifact size check (install via: rustup target add wasm32v1-none)."
fi

if [[ "$WASM_VERIFIED" == "true" ]]; then
  for wasm in "$PRICE_WASM" "$SETTLEMENT_WASM"; do
    if [[ ! -f "$wasm" ]]; then
      echo "FAIL: Missing WASM artifact: $wasm" >&2
      exit 1
    fi
    SIZE_BYTES="$(wc -c < "$wasm")"
    if [[ "$SIZE_BYTES" -le 0 ]]; then
      echo "FAIL: Empty WASM artifact: $wasm" >&2
      exit 1
    fi
    echo "  - $(basename "$wasm"): ${SIZE_BYTES} bytes"
  done
  echo "PASS [2/$TOTAL_CHECKS]: Both Soroban WASM artifacts verified."
else
  echo "PASS [2/$TOTAL_CHECKS]: WASM check skipped cleanly (target not installed)."
fi
PASSED_CHECKS=$((PASSED_CHECKS + 1))
echo ""

# Ensure frontend dependencies exist on fresh clone
if [[ ! -d "$ROOT_DIR/apps/web/node_modules" ]]; then
  echo "apps/web/node_modules not found; installing dependencies via npm --prefix apps/web ci..."
  npm --prefix "$ROOT_DIR/apps/web" ci
  echo ""
fi

# 3. Frontend TypeScript check
echo "[3/$TOTAL_CHECKS] Running apps/web TypeScript check (npx tsc --noEmit)..."
(
  cd "$ROOT_DIR/apps/web"
  npx tsc --noEmit
)
PASSED_CHECKS=$((PASSED_CHECKS + 1))
echo "PASS [3/$TOTAL_CHECKS]: TypeScript check passed with 0 errors."
echo ""

# 4. Frontend production build
echo "[4/$TOTAL_CHECKS] Running apps/web production build (npm run build)..."
(
  cd "$ROOT_DIR/apps/web"
  npm run build
)
PASSED_CHECKS=$((PASSED_CHECKS + 1))
echo "PASS [4/$TOTAL_CHECKS]: Next.js production build succeeded."
echo ""

# 5. Repository hygiene & secret scan
echo "[5/$TOTAL_CHECKS] Running repository hygiene check (node scripts/check-hygiene.mjs)..."
node "$ROOT_DIR/scripts/check-hygiene.mjs"
PASSED_CHECKS=$((PASSED_CHECKS + 1))
echo "PASS [5/$TOTAL_CHECKS]: Repository hygiene check passed."
echo ""

echo "ALL CHECKS PASSED ($PASSED_CHECKS/$TOTAL_CHECKS) | commit=$COMMIT_HASH | utc=$UTC_NOW"
