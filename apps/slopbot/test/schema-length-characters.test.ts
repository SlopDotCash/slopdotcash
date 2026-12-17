// spec/slopbot/review.md, "Every call is free, attributed and accounted"
import { assert, describe, it } from "@effect/vitest";
import { schemaMismatch } from "../src/route/refusal.ts";

describe("schemaMismatch", () => {
  it("a string length bound counts characters, not UTF-16 units", () => {
    assert.strictEqual(schemaMismatch("\u{1F600}", { type: "string", minLength: 2 }), "the reply is shorter than 2 characters");
    assert.strictEqual(schemaMismatch("\u{1F600}", { type: "string", maxLength: 1 }), undefined);
    assert.strictEqual(schemaMismatch("abcd", { type: "string", minLength: 2, maxLength: 4 }), undefined);
    assert.strictEqual(schemaMismatch("abcde", { type: "string", maxLength: 4 }), "the reply is longer than 4 characters");
  });
});
