import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { snapshotGenDir } from "../../gen-fast.ts";

describe("snapshotGenDir", () => {
  it("includes nested generated files", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-gen-"));
    try {
      fs.mkdirSync(path.join(dir, "sub"));
      fs.writeFileSync(path.join(dir, "sub", "mod.ts"), "export const x = 1;\n");
      const before = snapshotGenDir(dir, false);
      expect(before?.map(([name]) => name)).toContain("sub/mod.ts");
      fs.writeFileSync(path.join(dir, "sub", "mod.ts"), "export const x = 12345;\n");
      expect(snapshotGenDir(dir, false)).not.toEqual(before);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
