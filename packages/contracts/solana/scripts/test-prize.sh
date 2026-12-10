#!/usr/bin/env bash
# Checks integration/prize.mjs against fixtures the program writes, then runs the deployable
# sBPFv3 build of slop-prize (--arch v3 --tools-version v1.57, never the LiteSVM v2 test build)
# on an isolated local validator with integration/prize.e2e.mjs.
#   SLOP_SOLANA_VALIDATOR=host       the solana-test-validator on PATH; CI puts Agave 4.3.0 there
#   SLOP_SOLANA_VALIDATOR=container  the reviewed validator image of scripts/local-solana-validator.mjs
#   SLOP_SOLANA_TEST_ARTIFACT=dir    the retained CI build instead of a local build
# Local test funds and fixture keys only. Nothing here can reach a public cluster.
set -euo pipefail
cd "$(dirname "$0")/.."
program=slop_prize
mkdir -p .local
if [[ ! -f .local/payer.json ]]; then
  solana-keygen new --no-bip39-passphrase --silent --outfile .local/payer.json >/dev/null
fi
npm ci --ignore-scripts --legacy-peer-deps
node --test --test-reporter=spec integration/prize-bytes.test.mjs
rpc_port=${SLOP_PRIZE_RPC_PORT:-19099}
faucet_port=$((rpc_port + 41))
dynamic_ports="$((rpc_port + 2))-$((rpc_port + 31))"
export ANCHOR_PROVIDER_URL="http://127.0.0.1:$rpc_port"
export ANCHOR_WALLET="$PWD/.local/payer.json"
validator_mode=${SLOP_SOLANA_VALIDATOR:-host}
case "$validator_mode" in container|host) ;; *) echo 'SLOP_SOLANA_VALIDATOR must be container or host' >&2; exit 2 ;; esac
validator_pid=""
validator_receipt=""
receipt_state() {
  node -e 'try { process.stdout.write(JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8")).state ?? ""); } catch {}' "$validator_receipt"
}
healthy() {
  node -e 'fetch(process.argv[1], { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getHealth" }) }).then((r) => r.json()).then((b) => process.exit(b.result === "ok" ? 0 : 1)).catch(() => process.exit(1))' "$ANCHOR_PROVIDER_URL"
}
stop_validator() {
  if [[ -z "$validator_pid" ]]; then return 0; fi
  local status=0
  kill -TERM "$validator_pid" 2>/dev/null || true
  wait "$validator_pid" 2>/dev/null || status=$?
  validator_pid=""
  if [[ "$validator_mode" == container && "$(receipt_state)" != "stopped" ]]; then
    printf '%s\n' "The owned validator did not confirm cleanup: $validator_receipt" >&2
    return 1
  fi
  if [[ "$validator_mode" == host ]]; then
    for attempt in $(seq 1 40); do
      if ! healthy; then return 0; fi
      sleep 0.25
    done
    printf '%s\n' 'The host validator still answers after termination.' >&2
    return 1
  fi
  if [[ "$status" != 0 && "$status" != 143 ]]; then return "$status"; fi
}
cleanup() {
  local status=$?
  trap - EXIT
  if ! stop_validator; then
    printf '%s\n' 'Validator cleanup failed.' >&2
    if [[ "$status" == 0 ]]; then status=1; fi
  fi
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
trap 'exit 129' HUP
start_validator() {
  local genesis
  genesis=$(node integration/prize-preload.mjs)
  read -ra arguments <<<"$genesis"
  local mounts=()
  local index path
  for ((index=0; index<${#arguments[@]}; index++)); do
    if [[ "${arguments[index]}" == "--account" ]]; then
      path="${arguments[index+2]}"
      if [[ "$path" != /* ]]; then path="$PWD/$path"; fi
      arguments[index+2]="$path"
      mounts+=(--readonly-mount "$path")
      index=$((index + 2))
    fi
  done
  if [[ "$validator_mode" == host ]]; then
    if healthy; then
      printf '%s\n' "Another validator already answers on $ANCHOR_PROVIDER_URL." >&2
      return 1
    fi
    solana-test-validator --version
    solana-test-validator --reset --quiet --ledger "$PWD/.local/prize-ledger" \
      --bind-address 127.0.0.1 --rpc-port "$rpc_port" --faucet-port "$faucet_port" \
      --gossip-port "$((rpc_port + 32))" \
      --dynamic-port-range "$dynamic_ports" --mint "$(solana-keygen pubkey .local/payer.json)" \
      "${arguments[@]}" >.local/prize-validator.log 2>&1 &
    validator_pid=$!
    for attempt in $(seq 1 120); do
      if ! kill -0 "$validator_pid" 2>/dev/null; then
        cat .local/prize-validator.log >&2
        return 1
      fi
      if healthy; then return 0; fi
      sleep 1
    done
    cat .local/prize-validator.log >&2
    return 1
  fi
  validator_receipt=$(mktemp "$PWD/.local/prize-receipt.XXXXXX")
  SLOP_SOLANA_CONTAINER_RECEIPT="$validator_receipt" node ../../../scripts/local-solana-validator.mjs "${mounts[@]}" -- --reset --quiet --ledger "$PWD/.local/prize-ledger" --rpc-port "$rpc_port" --faucet-port "$faucet_port" --dynamic-port-range "$dynamic_ports" "${arguments[@]}" >.local/prize-validator.log 2>&1 &
  validator_pid=$!
  for attempt in $(seq 1 120); do
    if ! kill -0 "$validator_pid" 2>/dev/null; then
      cat .local/prize-validator.log >&2
      return 1
    fi
    if [[ "$(receipt_state)" == "ready" ]]; then break; fi
    sleep 1
  done
  if [[ "$(receipt_state)" != "ready" ]]; then
    cat .local/prize-validator.log >&2
    return 1
  fi
  node scripts/airdrop-local.mjs
}
# CI runs the retained build of the pinned image; its IDL check is the fixture test above.
# Local runs build the deployable program and its IDL here, and the committed IDL must match.
if [[ -n "${SLOP_SOLANA_TEST_ARTIFACT:-}" ]]; then
  node scripts/prize-artifact.mjs "$SLOP_SOLANA_TEST_ARTIFACT"
else
  cargo build-sbf --manifest-path programs/slop-prize/Cargo.toml --arch v3 --tools-version v1.57 -- --locked
  mkdir -p target/idl
  anchor idl build -p "$program" --out "target/idl/$program.json"
  node -e 'const fs = require("node:fs"); const read = (path) => JSON.stringify(JSON.parse(fs.readFileSync(path, "utf8"))); if (read(process.argv[1]) !== read(process.argv[2])) { console.error("idl/" + process.argv[3] + ".json is stale: copy the built IDL over it."); process.exit(1); }' "target/idl/$program.json" "idl/$program.json" "$program"
fi
start_validator
node --test --test-force-exit --test-reporter=spec --test-isolation=none --test-concurrency=1 integration/prize.e2e.mjs
