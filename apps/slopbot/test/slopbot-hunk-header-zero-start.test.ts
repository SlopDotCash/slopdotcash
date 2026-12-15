// spec/slopbot/valueEvidence.md, "An accepted-patch replay counts only when every submitted file replays onto the accepted parent to the exact accepted bytes"
import { describe, expect, it } from "vitest";
import { hunkHeader } from "../src/value/proofs/patchReplay.ts";
describe("hunk header zero start", () => {
  it("a zero start with lines is refused", () => {
    expect(hunkHeader("@@ -0,1 +1 @@").ok).toBe(false);
    expect(hunkHeader("@@ -1 +0,1 @@").ok).toBe(false);
    expect(hunkHeader("@@ -0 +1 @@").ok).toBe(false);
  });
  it("empty and ordinary sides still read", () => {
    expect(hunkHeader("@@ -0,0 +1 @@")).toMatchObject({ ok: true, oldStart: 0, oldCount: 0, newStart: 1, newCount: 1 });
    expect(hunkHeader("@@ -1,2 +3,4 @@ label")).toMatchObject({ ok: true, oldStart: 1, oldCount: 2, newStart: 3, newCount: 4 });
  });
});
