import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { onPath } from "../../run.ts";

describe("onPath empty PATH entry", () => {
  it("searches the current directory for an empty PATH entry", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "slop-onpath-"));
    const cwd = process.cwd();
    const previousPath = process.env.PATH;
    try {
      const tool = path.join(root, "mytool");
      fs.writeFileSync(tool, "#!/bin/sh\n");
      fs.chmodSync(tool, 0o755);
      process.chdir(root);
      process.env.PATH = ["/nonexistent", ""].join(path.delimiter);
      expect(onPath("mytool")).toBe("mytool");
      process.env.PATH = ["", "/nonexistent"].join(path.delimiter);
      expect(onPath("mytool")).toBe("mytool");
    } finally {
      process.env.PATH = previousPath;
      process.chdir(cwd);
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
