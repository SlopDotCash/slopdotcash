import { mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { boxHomeFiles } from "../machine.ts";

describe("boxHomeFiles", () => {
  it("a home file that symlinks outside the home is not sent", () => {
    const home = mkdtempSync(join(tmpdir(), "vibestack-home-"));
    const outside = mkdtempSync(join(tmpdir(), "vibestack-outside-"));
    writeFileSync(join(outside, "secret.txt"), "secret");
    symlinkSync(join(outside, "secret.txt"), join(home, "link.txt"));
    expect(boxHomeFiles({ homeFiles: ["link.txt"] }, home)).toEqual([]);
  });

  it("a regular home file is still sent", () => {
    const home = mkdtempSync(join(tmpdir(), "vibestack-home-"));
    writeFileSync(join(home, "ok.txt"), "ok");
    expect(boxHomeFiles({ homeFiles: ["ok.txt"] }, home).map(([name, bytes]) => [name, bytes.toString()])).toEqual([["ok.txt", "ok"]]);
  });
});
