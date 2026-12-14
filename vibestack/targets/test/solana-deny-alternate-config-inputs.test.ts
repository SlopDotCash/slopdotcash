import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { solanaTarget } from "../solana.ts";
import { collectTargetFastStamps } from "../stamps.ts";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vs-sol-deny-alt-"));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("solana alternate deny config inputs", () => {
  it("stamps and fingerprints .deny.toml", () => {
    fs.writeFileSync(path.join(dir, "Cargo.toml"), "[package]\nname = \"demo\"\nversion = \"0.1.0\"\n");
    fs.writeFileSync(path.join(dir, ".deny.toml"), "v1\n");
    const stampNames = collectTargetFastStamps("solana", dir, dir).map(([name]) => name);
    const targetStampNames = solanaTarget.fastStamps!(dir, dir).map(([name]) => name);
    expect(stampNames).toContain(".deny.toml");
    expect(targetStampNames).toContain(".deny.toml");
    const before = solanaTarget.inputFingerprint!(dir, "tests", "normal");
    fs.writeFileSync(path.join(dir, ".deny.toml"), "v2\n");
    expect(solanaTarget.inputFingerprint!(dir, "tests", "normal")).not.toBe(before);
  });
});
