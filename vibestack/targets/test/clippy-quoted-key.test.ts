import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ensureClippyConfDir } from "../rust.ts";

describe("ensureClippyConfDir", () => {
  it("a quoted clippy key set to false is still the user's setting", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "clippy-"));
    fs.writeFileSync(path.join(dir, "clippy.toml"), '"allow-unwrap-in-tests" = false\n');
    expect(ensureClippyConfDir(dir, dir)).toBeUndefined();
    fs.writeFileSync(path.join(dir, "clippy.toml"), "allow-unwrap-in-tests = false\n");
    expect(ensureClippyConfDir(dir, dir)).toBeUndefined();
  });
});
