// spec/backend/blueskyReply.md, "Reply text is one to three hundred graphemes and at most three thousand bytes, with no control or direction characters"
import { assert, describe, it } from "@effect/vitest";
import { replyTextOf } from "../src/bluesky/replyText.ts";

const citation = `spec/backend/blueskyReply.md, "Reply text is one to three hundred graphemes and at most three thousand bytes, with no control or direction characters"`

describe("replyTextOf", () => {
  it(`refuses an over-long reply before counting graphemes (${citation})`, () => {
    assert.deepStrictEqual([replyTextOf("a".repeat(100000)), replyTextOf("a".repeat(3001) + "\u0007"), replyTextOf("hello"), replyTextOf("a".repeat(301)), replyTextOf("\u0301".repeat(3001)), replyTextOf("\u0301")], [{ kind: "refused", reason: "tooLong" }, { kind: "refused", reason: "hidden" }, { kind: "accepted", text: "hello" }, { kind: "refused", reason: "tooLong" }, { kind: "refused", reason: "empty" }, { kind: "refused", reason: "empty" }])
  })
})
