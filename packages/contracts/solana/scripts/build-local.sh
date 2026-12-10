#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
# SLOP_ESCROW_FEATURES is set only by test-e2e.sh; the public deploy script never sets it.
cargo build-sbf --manifest-path programs/slop-escrow/Cargo.toml --arch v3 --tools-version v1.57 -- --locked ${SLOP_ESCROW_FEATURES:+--features "$SLOP_ESCROW_FEATURES"}
anchor idl build -p slop_escrow --out target/idl/slop_escrow.json
cargo build-sbf --manifest-path programs/slop-prize/Cargo.toml --arch v3 --tools-version v1.57 -- --locked
anchor idl build -p slop_prize --out target/idl/slop_prize.json
