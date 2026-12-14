import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runSolidityStaticAudit } from "../solidity.ts";
import { makeTestMemory, makeTestOwnerConfig } from "./_helpers.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
  delete process.env.FAKE_ADERYN_MODE;
});

describe("runSolidityStaticAudit aderyn report", () => {
  it("fails when aderyn crashes after a clean run, instead of reading its report", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-aderyn-"));
    dirs.push(root);
    const ownerDir = path.join(root, "contracts");
    fs.mkdirSync(path.join(ownerDir, "src"), { recursive: true });
    fs.writeFileSync(path.join(ownerDir, "src", "Vault.sol"), "contract Vault {}\n", "utf8");
    const fakeBin = path.join(root, "fake-bin");
    fs.mkdirSync(fakeBin, { recursive: true });
    fs.writeFileSync(
      path.join(fakeBin, "aderyn"),
      [
        "#!/bin/sh",
        'if [ "$1" = "--version" ]; then echo "aderyn 0.6.0"; exit 0; fi',
        'if [ "$FAKE_ADERYN_MODE" = "crash" ]; then echo "aderyn panicked" >&2; exit 1; fi',
        'out=""',
        'while [ $# -gt 0 ]; do',
        '  if [ "$1" = "-o" ]; then out="$2"; shift 2; else shift; fi',
        "done",
        'printf \'{"high_issues":{"issues":[]}}\' > "$out"',
        "exit 0",
        "",
      ].join("\n"),
      { mode: 0o755 },
    );
    const req = (dirPrefix: string) => ({
      root,
      ownerDir,
      dirPrefix,
      owner: makeTestOwnerConfig("solidity", "forge", "forge"),
      specs: [],
      models: new Map(),
      memory: makeTestMemory(root),
    });
    const prevPath = process.env.PATH ?? "";
    try {
      process.env.PATH = `${fakeBin}${path.delimiter}${prevPath}`;
      const clean = await runSolidityStaticAudit(req("contracts"), "aderyn");
      expect(clean.ok, clean.detail).toBe(true);
      process.env.FAKE_ADERYN_MODE = "crash";
      const crashed = await runSolidityStaticAudit(req("contracts-again"), "aderyn");
      expect(crashed.ok).toBe(false);
      expect(crashed.summary).toContain("Aderyn static audit failed");
    } finally {
      process.env.PATH = prevPath;
    }
  });
});
