import { mkdtempSync, renameSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { binaryStatKey } from "../shared.ts";
describe("binaryStatKey", () => {
  it("changes when a same-size binary is replaced with its mtime restored", () => {
    const root = mkdtempSync(join(tmpdir(), "vibestack-binary-stat-"));
    const binary = join(root, "tool");
    const replacement = join(root, "tool.next");
    const stamp = new Date("2026-01-01T00:00:00Z");
    writeFileSync(binary, "aaaa"); utimesSync(binary, stamp, stamp);
    const before = binaryStatKey(binary);
    writeFileSync(replacement, "bbbb"); utimesSync(replacement, stamp, stamp);
    renameSync(replacement, binary); utimesSync(binary, stamp, stamp);
    expect(binaryStatKey(binary)).not.toBe(before);
    expect(binaryStatKey(binary)).toBe(binaryStatKey(binary));
  });
});
