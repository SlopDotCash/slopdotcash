import { mkdirSync, mkdtempSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { newestMtimeIn } from "../explore.ts";
describe("newestMtimeIn symlinked directories", () => {
  it("sees a newer file below a linked directory without looping on a cycle", () => {
    const root = mkdtempSync(join(tmpdir(), "vibestack-newest-mtime-"));
    const src = join(root, "src");
    const real = join(root, "real");
    mkdirSync(src); mkdirSync(real);
    writeFileSync(join(real, "new.ts"), "export {};");
    symlinkSync(real, join(src, "link"), "dir");
    symlinkSync(src, join(real, "cycle"), "dir");
    const old = new Date(Date.now() - 60_000);
    const limit = Date.now() - 30_000;
    utimesSync(join(real, "new.ts"), new Date(), new Date());
    utimesSync(real, old, old); utimesSync(src, old, old);
    expect(newestMtimeIn(src, limit)).toBe(false);
    expect(newestMtimeIn(src, Date.now() + 60_000)).toBe(true);
  });
});
