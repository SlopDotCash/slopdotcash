import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { collectOwnerFiles } from "../../targets/shared.ts";

describe("collectOwnerFiles", () => {
  it("collects a symlinked file and does not loop through a symlinked directory", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "collect-owner-files-"));
    try {
      fs.mkdirSync(path.join(dir, "real"));
      fs.writeFileSync(path.join(dir, "real", "a.ts"), "x");
      fs.symlinkSync(path.join(dir, "real", "a.ts"), path.join(dir, "link.ts"));
      fs.symlinkSync(path.join(dir, "real"), path.join(dir, "linkdir"));
      fs.symlinkSync(dir, path.join(dir, "real", "loop"));
      const found = collectOwnerFiles(dir, new Set(), (name) => name.endsWith(".ts"))
        .map((file) => path.relative(dir, file))
        .sort();
      expect(found).toEqual(["link.ts", path.join("real", "a.ts")]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
