import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { findBinaryIn } from "../../targets/shared.ts";

describe("findBinaryIn", () => {
  it("does not return a directory named like the tool", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "find-binary-"));
    try {
      fs.mkdirSync(path.join(dir, "vibestack-no-such-tool"));
      expect(findBinaryIn("vibestack-no-such-tool", [dir])).toBeUndefined();
      fs.rmdirSync(path.join(dir, "vibestack-no-such-tool"));
      const file = path.join(dir, "vibestack-no-such-tool");
      fs.writeFileSync(file, "#!/bin/sh\n");
      fs.chmodSync(file, 0o755);
      expect(findBinaryIn("vibestack-no-such-tool", [dir])).toBe(file);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
