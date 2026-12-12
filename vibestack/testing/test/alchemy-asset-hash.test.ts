import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { hashAssetDirectory } from "../../alchemy.ts";

describe("hashAssetDirectory symbolic links", () => {
  it("hashes the files under a symlinked directory, like a symlinked file", () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-asset-hash-"));
    try {
      fs.mkdirSync(path.join(scratch, "assets"));
      fs.mkdirSync(path.join(scratch, "shared"));
      fs.writeFileSync(path.join(scratch, "assets/index.html"), "hi");
      fs.writeFileSync(path.join(scratch, "shared/app.js"), "v1");
      fs.symlinkSync(path.join(scratch, "shared"), path.join(scratch, "assets/linked"));
      const before = hashAssetDirectory(path.join(scratch, "assets"));
      expect(before.fileCount).toBe(2);
      fs.writeFileSync(path.join(scratch, "shared/app.js"), "v2-changed");
      const after = hashAssetDirectory(path.join(scratch, "assets"));
      expect(after.fileCount).toBe(2);
      expect(after.hash).not.toBe(before.hash);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });

  it("refuses a broken symbolic link and a symbolic link cycle instead of hashing around them", () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-asset-hash-"));
    try {
      fs.mkdirSync(path.join(scratch, "assets"));
      fs.writeFileSync(path.join(scratch, "assets/index.html"), "hi");
      fs.symlinkSync(path.join(scratch, "missing.js"), path.join(scratch, "assets/broken.js"));
      expect(() => hashAssetDirectory(path.join(scratch, "assets"))).toThrow(/broken symbolic link: broken\.js/);
      fs.rmSync(path.join(scratch, "assets/broken.js"));
      fs.symlinkSync(path.join(scratch, "assets"), path.join(scratch, "assets/loop"));
      expect(() => hashAssetDirectory(path.join(scratch, "assets"))).toThrow(/symbolic link cycle: loop/);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
