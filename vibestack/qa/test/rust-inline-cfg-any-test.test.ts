import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { isRunnableTestPath } from "../stories.ts";

const tempDirs: string[] = [];
function rustFile(cfg: string): { root: string; file: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "vs-qa-rust-cfg-"));
  tempDirs.push(root);
  fs.mkdirSync(path.join(root, "src"), { recursive: true });
  const file = path.join(root, "src", "lib.rs");
  fs.writeFileSync(file, `${cfg}\nmod tests { #[test] fn t() {} }\n`);
  return { root, file };
}
afterAll(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
});

describe("rust inline tests under a compound cfg", () => {
  it("recognises cfg(any(test, ...)) and cfg(all(test, ...)) as runnable", () => {
    for (const cfg of ['#[cfg(any(test, feature = "x"))]', "#[cfg(all(test, unix))]", "#[cfg(test)]"]) {
      const { root, file } = rustFile(cfg);
      expect(isRunnableTestPath(file, [], root)).toBe(true);
    }
  });

  it("does not treat cfg(not(test)) or a feature named test as test code", () => {
    for (const cfg of ["#[cfg(not(test))]", '#[cfg(feature = "test")]']) {
      const { root, file } = rustFile(cfg);
      expect(isRunnableTestPath(file, [], root)).toBe(false);
    }
  });
});
