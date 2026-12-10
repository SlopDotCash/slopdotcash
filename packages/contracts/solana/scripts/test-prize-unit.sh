#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
manifest=programs/slop-prize/Cargo.toml
cargo build-sbf --manifest-path "$manifest" --arch v3 --tools-version v1.57 -- --locked
node -e 'const b=require("fs").readFileSync(process.argv[1]);if(b.includes(process.argv[2]))throw new Error("The deployable build carries the rehearsal marker")' target/deploy/slop_prize.so "slop-prize rehearsal build"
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
