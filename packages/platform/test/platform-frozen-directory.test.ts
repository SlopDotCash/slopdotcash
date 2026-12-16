// spec/operations/release.md, "Every required check binds the same source and built artifact"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { verifyFrozen } from "../src/testing/frozen.ts";

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true });
  }
});

describe("frozen file verification", () => {
  it("reports a frozen path replaced by a directory as a mismatch (spec/operations/release.md, \"Every required check binds the same source and built artifact\")", () => {
    const root = mkdtempSync(join(tmpdir(), "frozen-directory-"));
    tempDirs.push(root);
    const expected = "0".repeat(64);
    const manifest = join(root, "frozen.json");
    writeFileSync(manifest, `${JSON.stringify({ source: "test", ignore: [], files: { "frozen.txt": expected, "missing.txt": expected } })}\n`);
    mkdirSync(join(root, "frozen.txt"));

    expect(verifyFrozen(root, manifest)).toEqual([
      { path: "frozen.txt", expected, actual: "unreadable" },
      { path: "missing.txt", expected, actual: "missing" },
    ]);
  });
});
