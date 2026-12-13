import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { copyLocalImports } from "../../compare.ts";

describe("copyLocalImports ambiguity", () => {
  it("refuses when both the file and directory index forms exist", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "compare-ambiguous-"));
    try {
      const src = path.join(root, "src");
      const dest = path.join(root, "dest");
      fs.mkdirSync(path.join(src, "target"), { recursive: true });
      fs.mkdirSync(dest, { recursive: true });
      fs.writeFileSync(path.join(src, "target.md"), "file\n");
      fs.writeFileSync(path.join(src, "target", "index.md"), "index\n");
      expect(() => copyLocalImports('import target from "./target"', src, dest)).toThrow(/ambiguous/);
      fs.rmSync(path.join(src, "target", "index.md"));
      copyLocalImports('import target from "./target"', src, dest);
      expect(fs.readFileSync(path.join(dest, "target.md"), "utf8")).toBe("file\n");
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
