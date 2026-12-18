// spec/operations/release.md, "Workers publish before the static site, each only when its own release variable is enabled"
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { declaredWrites } from "../src/release/publish/declared.ts";

describe("declaredWrites", () => {
  it("reads the writes a rewritten tables module now declares, not the cached first import", async () => {
    const file = join(mkdtempSync(join(tmpdir(), "declared-writes-")), "tables.mjs");
    writeFileSync(file, "export const writes = ['a'];\n");
    expect(await declaredWrites(file)).toEqual(["a"]);
    writeFileSync(file, "export const writes = ['a', 'b', 'c'];\n");
    expect(await declaredWrites(file)).toEqual(["a", "b", "c"]);
  });
});
