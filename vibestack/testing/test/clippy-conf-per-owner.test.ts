import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ensureClippyConfDir } from "../../targets/rust.ts";

describe("ensureClippyConfDir", () => {
  it("keeps each owner's clippy config in its own conf dir", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "vs-rust-clippy-owners-"));
    try {
      const ownerA = path.join(root, "a");
      const ownerB = path.join(root, "b");
      fs.mkdirSync(ownerA, { recursive: true });
      fs.mkdirSync(ownerB, { recursive: true });
      fs.writeFileSync(path.join(ownerA, "clippy.toml"), 'msrv = "1.70"\n', "utf8");
      fs.writeFileSync(path.join(ownerB, "clippy.toml"), 'msrv = "1.80"\n', "utf8");
      const confA = ensureClippyConfDir(root, ownerA);
      const confB = ensureClippyConfDir(root, ownerB);
      expect(confA).toBeDefined();
      expect(confB).toBeDefined();
      expect(confA).not.toBe(confB);
      expect(fs.readFileSync(path.join(confA!, "clippy.toml"), "utf8")).toContain('msrv = "1.70"');
      expect(fs.readFileSync(path.join(confB!, "clippy.toml"), "utf8")).toContain('msrv = "1.80"');
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
