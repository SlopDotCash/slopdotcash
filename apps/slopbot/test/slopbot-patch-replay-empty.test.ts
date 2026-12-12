// spec/slopbot/valueEvidence.md, "An accepted-patch replay counts only when every submitted file replays onto the accepted parent to the exact accepted bytes"
import { describe, expect, it } from "vitest";
import { hasSubmittedPostimages, parseHunks, replay } from "../src/value/proofs/patchReplay.ts";

describe("accepted patch replay of empty transitions", () => {
  it("replays a modified file filled from empty", () => {
    const parsed = parseHunks("@@ -0,0 +1,2 @@\n+hello\n+world\n", false);
    expect(parsed.ok).toBe(true);
    expect(hasSubmittedPostimages("hello\nworld\n", parsed.hunks)).toBe(true);
    expect(replay("", parsed.hunks, parsed.hunks)).toEqual({ ok: true, text: "hello\nworld\n" });
  });

  it("replays a modified file emptied to nothing", () => {
    const parsed = parseHunks("@@ -1,2 +0,0 @@\n-hello\n-world\n", false);
    expect(parsed.ok).toBe(true);
    expect(hasSubmittedPostimages("", parsed.hunks)).toBe(true);
    expect(hasSubmittedPostimages("still here\n", parsed.hunks)).toBe(false);
    expect(replay("hello\nworld\n", parsed.hunks, parsed.hunks)).toEqual({ ok: true, text: "" });
  });
});
