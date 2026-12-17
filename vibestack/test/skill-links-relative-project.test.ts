import { mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { pointsTo } from "../skill-links.ts";
describe("pointsTo with a relative source", () => {
  it("recognises a correct link when the source path is relative", () => {
    const root = mkdtempSync(join(tmpdir(), "vibestack-points-to-"));
    const source = join(root, "AGENTS.md");
    const destination = join(root, "CLAUDE.md");
    writeFileSync(source, "agents");
    symlinkSync(source, destination, "file");
    expect(pointsTo(destination, relative(process.cwd(), source))).toBe(true);
    expect(pointsTo(destination, relative(process.cwd(), join(root, "OTHER.md")))).toBe(false);
  });
});
