#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
manifest=programs/slop-prize/Cargo.toml
cargo build-sbf --manifest-path "$manifest" --arch v3 --tools-version v1.57 -- --locked
cargo build-sbf --manifest-path "$manifest" --arch v2 --tools-version v1.57 --sbf-out-dir target/deploy-v2 -- --locked
if [[ $# -gt 0 ]]; then
  files=("$@")
else
  files=()
  for path in programs/slop-prize/tests/*.rs; do
    files+=("$(basename "$path" .rs)")
  done
fi
cargo test --locked -p slop-prize --lib
for file in "${files[@]}"; do
  cargo test --locked -p slop-prize --test "$file"
done
