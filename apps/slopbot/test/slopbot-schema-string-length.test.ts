// spec/slopbot/review.md, "Every call is free, attributed and accounted"
import { describe, expect, it } from "vitest";
import { schemaMismatch } from "../src/route/refusal.ts";

describe("schema string length", () => {
  it("counts a surrogate pair as one character for minLength and maxLength", () => {
    expect(schemaMismatch("😀", { type: "string", minLength: 2 })).toContain("shorter than 2");
    expect(schemaMismatch("😀", { type: "string", maxLength: 1 })).toBeUndefined();
  });
  it("still measures plain text the same way", () => {
    expect(schemaMismatch("ab", { type: "string", minLength: 2 })).toBeUndefined();
    expect(schemaMismatch("a", { type: "string", minLength: 2 })).toContain("shorter than 2");
  });
});
