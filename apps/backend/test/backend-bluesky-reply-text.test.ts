// spec/backend/blueskyReply.md, "Reply text is one to three hundred graphemes and at most three thousand bytes, with no control or direction characters"
import { describe, expect, it } from "vitest";
import { replyTextOf } from "../src/bluesky/replyText.ts";

describe("replyTextOf unassigned characters", () => {
  it("refuses unassigned code points as hidden instead of accepting invisible text", () => {
    expect(replyTextOf("hi\u0378")).toEqual({ kind: "refused", reason: "hidden" });
    expect(replyTextOf("hi\uFFFF")).toEqual({ kind: "refused", reason: "hidden" });
  });

  it("still accepts ordinary reply text", () => {
    expect(replyTextOf("hello there")).toEqual({ kind: "accepted", text: "hello there" });
  });
});
