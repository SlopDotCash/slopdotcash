import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { built } from "../vitest.ts";

function pkg(exportsField: unknown) {
  const dir = mkdtempSync(join(tmpdir(), "vibestack-built-"));
  writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "x", exports: exportsField }));
  return dir;
}

describe("built", () => {
  it("an entry that climbs out of dist is not built output", () => {
    expect(built(pkg({ ".": "./dist/../src/index.js" }))).toBe(false);
    expect(built(pkg({ ".": "./src/index.js" }))).toBe(false);
  });

  it("entries that stay in dist are built output", () => {
    expect(built(pkg({ ".": "./dist/index.js" }))).toBe(true);
    expect(built(pkg({ ".": "./dist/sub/../index.mjs" }))).toBe(true);
  });
});
