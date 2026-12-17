import { mkdtempSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { specStamp } from "../src/project.ts";

describe("specStamp symlinked spec", () => {
  it("changes when the link target changes", () => {
    const root = mkdtempSync(join(tmpdir(), "vibestack-spec-stamp-"));
    const outside = mkdtempSync(join(tmpdir(), "vibestack-spec-target-"));
    mkdirSync(join(root, "spec"));
    const target = join(outside, "index.md");
    writeFileSync(target, "# One\n");
    symlinkSync(target, join(root, "spec", "index.md"));
    const before = specStamp(root);
    writeFileSync(target, "# One, changed and longer\n");
    expect(before).toBeDefined();
    expect(specStamp(root)).not.toBe(before);
  });
});
