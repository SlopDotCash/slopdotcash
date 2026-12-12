// spec/slopbot/review.md, "Every call is free, attributed and accounted"
import { describe, expect, it } from "vitest";
import { schemaMismatch } from "../src/route/refusal.ts";

describe("schema mismatch string length", () => {
  it('counts characters, not UTF-16 units, for minLength and maxLength (spec/slopbot/review.md, "Every call is free, attributed and accounted")', () => {
    expect(schemaMismatch("\u{1F600}", { type: "string", maxLength: 1 })).toBeUndefined();
    expect(schemaMismatch("\u{1F600}", { type: "string", minLength: 2 })).toBe("the reply is shorter than 2 characters");
    expect(schemaMismatch("\u{1F600}\u{1F600}", { type: "string", maxLength: 1 })).toBe("the reply is longer than 1 characters");
    expect(schemaMismatch("abc", { type: "string", minLength: 2, maxLength: 3 })).toBeUndefined();
  });
});
