// spec/backend/blueskyReply.md, "Reply text is one to three hundred graphemes and at most three thousand bytes, with no control or direction characters"
import { describe, expect, it } from "vitest";
import { replyTextOf } from "../src/bluesky/replyText.ts";

describe("reply text", () => {
  it("refuses unassigned characters", () => {
    expect(replyTextOf("\u0378")).toEqual({ kind: "refused", reason: "hidden" });
    expect(replyTextOf("a\ufffe")).toEqual({ kind: "refused", reason: "hidden" });
  });

  it("keeps real text", () => {
    expect(replyTextOf("hello")).toEqual({ kind: "accepted", text: "hello" });
  });
});
