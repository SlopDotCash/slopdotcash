import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { findBinaryIn } from "../shared.ts";

describe("findBinaryIn extra directories", () => {
  it("does not return a directory named like the tool", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-bin-"));
    fs.mkdirSync(path.join(dir, "definitely-not-on-path-tool"));
    const oldPath = process.env.PATH;
    process.env.PATH = "";
    try {
      expect(findBinaryIn("definitely-not-on-path-tool", [dir])).toBeUndefined();
      const file = path.join(dir, "real-tool");
      fs.writeFileSync(file, "#!/bin/sh\n");
      fs.chmodSync(file, 0o755);
      expect(findBinaryIn("real-tool", [dir])).toBe(file);
    } finally {
      process.env.PATH = oldPath;
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
