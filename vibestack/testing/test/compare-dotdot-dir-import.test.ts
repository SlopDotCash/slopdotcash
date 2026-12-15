import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { copyLocalImports } from "../../compare.ts";

describe("copyLocalImports", () => {
  it("copies an import from a directory whose name starts with two dots", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "compare-dotdot-"));
    try {
      const src = path.join(root, "src"), dest = path.join(root, "dest");
      fs.mkdirSync(path.join(src, "..foo"), { recursive: true });
      fs.mkdirSync(dest, { recursive: true });
      fs.writeFileSync(path.join(src, "..foo", "helper.md"), "helper\n");
      fs.writeFileSync(path.join(root, "outside.md"), "outside\n");
      copyLocalImports('import helper from "..foo/helper"\nimport outside from "../outside"', src, dest);
      expect(fs.readFileSync(path.join(dest, "..foo", "helper.md"), "utf8")).toBe("helper\n");
      expect(fs.existsSync(path.join(root, "outside.md"))).toBe(true);
      expect(fs.existsSync(path.join(dest, "..", "outside.md")) && fs.readFileSync(path.join(dest, "..", "outside.md"), "utf8")).toBe("outside\n");
      expect(fs.readdirSync(dest)).toEqual(["..foo"]);
    } finally { fs.rmSync(root, { recursive: true, force: true }); }
  });
});
