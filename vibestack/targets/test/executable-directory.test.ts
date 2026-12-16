import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isExecutableFile } from "../stamps.ts";

describe("isExecutableFile", () => {
  it("does not count a directory as an executable", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "vibe-exec-"));
    const dir = path.join(root, "forge");
    fs.mkdirSync(dir);
    expect(isExecutableFile(dir)).toBe(false);
    const file = path.join(root, "anvil");
    fs.writeFileSync(file, "#!/bin/sh\n", { mode: 0o755 });
    expect(isExecutableFile(file)).toBe(true);
    expect(isExecutableFile(path.join(root, "missing"))).toBe(false);
  });
});
