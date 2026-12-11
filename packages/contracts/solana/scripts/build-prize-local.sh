#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
cargo build-sbf --manifest-path programs/slop-prize/Cargo.toml --arch v3 --tools-version v1.57 -- --locked
mkdir -p target/idl
anchor idl build -p slop_prize --out target/idl/slop_prize.json
