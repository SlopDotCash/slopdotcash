import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { rustTarget } from "../rust.ts";
import { collectTargetFastStamps } from "../stamps.ts";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vs-rs-deny-alt-"));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("rust alternate deny config inputs", () => {
  it("stamps and fingerprints .deny.toml", () => {
    fs.writeFileSync(path.join(dir, "Cargo.toml"), "[package]\nname = \"demo\"\nversion = \"0.1.0\"\n");
    fs.writeFileSync(path.join(dir, ".deny.toml"), "v1\n");
    const stampNames = collectTargetFastStamps("rust", dir, dir).map(([name]) => name);
    const targetStampNames = rustTarget.fastStamps!(dir, dir).map(([name]) => name);
    expect(stampNames).toContain(".deny.toml");
    expect(targetStampNames).toContain(".deny.toml");
    const before = rustTarget.inputFingerprint!(dir, "tests", "normal");
    fs.writeFileSync(path.join(dir, ".deny.toml"), "v2\n");
    expect(rustTarget.inputFingerprint!(dir, "tests", "normal")).not.toBe(before);
  });
});
