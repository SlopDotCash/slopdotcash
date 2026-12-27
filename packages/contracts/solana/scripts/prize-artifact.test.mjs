import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const script = join(dirname(fileURLToPath(import.meta.url)), "prize-artifact.mjs");
const image =
  "solanafoundation/solana-verifiable-build@sha256:" + "a".repeat(64);

// A clean throwaway repository whose HEAD the manifest can name, so the
// script reaches the manifest checks without touching this checkout.
function fixture(bytes, overrides = {}) {
  const root = mkdtempSync(join(tmpdir(), "slop-prize-artifact-"));
  const git = (...args) =>
    execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
  git("init", "-q");
  mkdirSync(join(root, "packages/contracts/solana"), { recursive: true });
  writeFileSync(join(root, "packages/contracts/solana/.gitkeep"), "");
  git("add", ".");
  git("-c", "user.name=test", "-c", "user.email=test@example.com", "commit", "-qm", "fixture");
  const directory = join(root, "artifact");
  mkdirSync(directory);
  writeFileSync(join(directory, "slop_prize.so"), bytes);
  const manifest = {
    schemaVersion: 2,
    sourceCommit: git("rev-parse", "HEAD"),
    solanaSourceTree: git("rev-parse", "HEAD:packages/contracts/solana"),
    buildImage: image,
    platform: "linux/amd64",
    sbpfArch: "v3",
    platformTools: "v1.57",
    command:
      "cargo build-sbf --manifest-path programs/slop-prize/Cargo.toml --arch v3 --tools-version v1.57 -- --locked",
    cargoFeatures: [],
    file: "slop_prize.so",
    sha256: createHash("sha256").update(bytes).digest("hex"),
    sizeBytes: bytes.length,
    workflowRun: "123",
    workflowAttempt: "1",
    ...overrides,
  };
  writeFileSync(
    join(directory, "slop-prize.manifest.json"),
    JSON.stringify(manifest),
  );
  const env = { ...process.env, SLOP_SOLANA_BUILD_IMAGE: image };
  delete env.GITHUB_RUN_ID;
  delete env.GITHUB_RUN_ATTEMPT;
  delete env.SLOP_SOLANA_ARTIFACT_ATTEMPT;
  return spawnSync(process.execPath, [script, directory], {
    cwd: root,
    env,
    encoding: "utf8",
  });
}

test("a manifest naming a program too small for an ELF header is refused, not crashed on", () => {
  const bytes = Buffer.from([0x7f, 0x45, 0x4c, 0x46, 2, 1, 1, 0, 0, 0]);
  const result = fixture(bytes);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /does not match the checked source and build run/);
  assert.doesNotMatch(result.stderr, /RangeError/);
});

test("a manifest without a numeric workflow run is refused even with no run in the environment", () => {
  const bytes = Buffer.alloc(64);
  bytes.set([0x7f, 0x45, 0x4c, 0x46, 2, 1]);
  bytes.writeUInt16LE(247, 18);
  bytes.writeUInt32LE(3, 48);
  const result = fixture(bytes, { workflowRun: "run-1" });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /does not match the checked source and build run/);
});
