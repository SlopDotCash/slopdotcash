// spec/points/authorship.md, "A fresh unassessed implementation is held when its acceptance repeats rewarded work or has no commit census"
import { describe, expect, it } from "vitest";
import { parseArchivePatch } from "../src/corrections/reviewed/replay/archiveSignedEdits.ts";

const patch = (path: string) => [
  `diff --git a/${path} b/${path}`,
  `index ${"a".repeat(40)}..${"b".repeat(40)} 100644`,
  `--- a/${path}`,
  `+++ b/${path}`,
  "@@ -1 +1 @@",
  "-old line here",
  "+new line here",
  "",
].join("\n");

describe("archived patch", () => {
  it("reads no archived patch naming a dot-segment path", () => {
    expect([...parseArchivePatch(patch("src/index.ts")).keys()]).toEqual(["src/index.ts"]);
    expect(() => parseArchivePatch(patch("../../etc/passwd"))).toThrow();
    expect(() => parseArchivePatch(patch("src/./index.ts"))).toThrow();
    expect(() => parseArchivePatch(patch("/etc/passwd"))).toThrow();
  });
});
