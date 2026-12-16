import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { writeAtomically } from "../lock.ts";

describe("writeAtomically", () => {
  it("keeps an existing file's mode when no mode is given", () => {
    const previous = process.umask(0o022);
    try {
      const root = fs.mkdtempSync(path.join(os.tmpdir(), "vibe-atomic-"));
      const file = path.join(root, "secret.json");
      fs.writeFileSync(file, "old", { mode: 0o600 });
      writeAtomically(file, "new");
      expect(fs.readFileSync(file, "utf8")).toBe("new");
      expect(fs.statSync(file).mode & 0o777).toBe(0o600);
      writeAtomically(file, "newer", { mode: 0o644 });
      expect(fs.statSync(file).mode & 0o777).toBe(0o644);
    } finally {
      process.umask(previous);
    }
  });
});
