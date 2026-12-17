import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { offered } from "../../explore.ts";

describe("offered wildcard exports", () => {
  it("offers only the files the wildcard pattern names", () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-offered-"));
    try {
      fs.mkdirSync(path.join(scratch, "features/nested"), { recursive: true });
      fs.writeFileSync(path.join(scratch, "package.json"), JSON.stringify({
        name: "fixture",
        exports: { "./features/*.js": "./features/*.js" },
      }));
      for (const file of ["features/a.js", "features/nested/b.js", "features/readme.md", "features/c.ts"]) {
        fs.writeFileSync(path.join(scratch, file), "x\n");
      }
      const found = offered(scratch).map((file) => path.relative(scratch, file).split(path.sep).join("/")).sort();
      expect(found).toEqual(["features/a.js", "features/nested/b.js"]);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
