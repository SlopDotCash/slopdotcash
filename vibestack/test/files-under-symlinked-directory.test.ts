import { mkdtempSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { filesUnder } from "../util.ts";

describe("filesUnder symlinked directories", () => {
  it("lists files below a linked directory without looping on a cycle", () => {
    const root = mkdtempSync(join(tmpdir(), "vibestack-files-under-"));
    mkdirSync(join(root, "src", "real"), { recursive: true });
    writeFileSync(join(root, "src", "real", "a.txt"), "a");
    symlinkSync(join(root, "src", "real"), join(root, "src", "link"), "dir");
    symlinkSync(join(root, "src"), join(root, "src", "real", "cycle"), "dir");
    expect(filesUnder(root, "src")).toEqual(["src/link/a.txt", "src/real/a.txt"]);
  });
});
