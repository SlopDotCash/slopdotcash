import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { findBin } from "../../run.ts";

describe("findBin", () => {
  it("skips a directory or non-executable file and returns the executable further up", () => {
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "slop-findbin-"));
    try {
      const name = process.platform === "win32" ? "slop-findbin-probe.cmd" : "slop-findbin-probe";
      const parentBin = path.join(scratch, "node_modules", ".bin");
      const child = path.join(scratch, "packages", "a");
      const childBin = path.join(child, "node_modules", ".bin");
      fs.mkdirSync(parentBin, { recursive: true });
      fs.mkdirSync(childBin, { recursive: true });
      const parentCandidate = path.join(parentBin, name);
      const childCandidate = path.join(childBin, name);
      fs.writeFileSync(parentCandidate, "#!/bin/sh\nexit 0\n", { mode: 0o755 });

      fs.mkdirSync(childCandidate);
      expect(findBin("slop-findbin-probe", child)).toBe(parentCandidate);
      fs.rmSync(childCandidate, { recursive: true, force: true });

      fs.writeFileSync(childCandidate, "#!/bin/sh\nexit 0\n", { mode: 0o644 });
      if (process.platform !== "win32") {
        expect(findBin("slop-findbin-probe", child)).toBe(parentCandidate);
      }

      fs.chmodSync(childCandidate, 0o755);
      expect(findBin("slop-findbin-probe", child)).toBe(childCandidate);
    } finally {
      fs.rmSync(scratch, { recursive: true, force: true });
    }
  });
});
