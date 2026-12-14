import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ensureClippyConfDir } from "../rust.ts";

const dirs: string[] = [];
function project(clippyToml: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vibestack-clippy-conf-"));
  dirs.push(dir);
  fs.writeFileSync(path.join(dir, "clippy.toml"), clippyToml, "utf8");
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe("ensureClippyConfDir with a table in clippy.toml", () => {
  it("writes the test allowances at the top level, before the table", () => {
    const root = project('[[disallowed-types]]\npath = "std::collections::HashMap"\n');
    const confDir = ensureClippyConfDir(root, root);
    const merged = fs.readFileSync(path.join(confDir!, "clippy.toml"), "utf8");
    const tableAt = merged.indexOf("[[disallowed-types]]");
    for (const key of ["allow-unwrap-in-tests", "allow-expect-in-tests", "allow-panic-in-tests", "allow-dbg-in-tests"]) {
      const at = merged.indexOf(`${key} = true`);
      expect(at).toBeGreaterThanOrEqual(0);
      expect(at).toBeLessThan(tableAt);
    }
    expect(merged).toContain('path = "std::collections::HashMap"');
  });

  it("still respects a top-level allowance set to false, and keeps plain settings", () => {
    const refused = project("allow-unwrap-in-tests = false\n");
    expect(ensureClippyConfDir(refused, refused)).toBeUndefined();
    const plain = project('msrv = "1.85"\n');
    const confDir = ensureClippyConfDir(plain, plain);
    const merged = fs.readFileSync(path.join(confDir!, "clippy.toml"), "utf8");
    expect(merged).toContain("allow-unwrap-in-tests = true");
    expect(merged).toContain('msrv = "1.85"');
  });
});
