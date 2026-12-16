import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { usesVibe } from "../vitest.ts";

const tempDirs: string[] = [];
afterAll(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
});

describe("usesVibe", () => {
  it("treats a regular file named gen as no generated directory", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vs-vitest-gen-"));
    tempDirs.push(dir);
    fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: "fixture", private: true }));
    fs.writeFileSync(path.join(dir, "gen"), "not a directory");
    expect(usesVibe(dir)).toBe(false);
  });
});
