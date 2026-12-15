// spec/slopbot/review.md, "Every call is free, attributed and accounted"
import { describe, expect, it } from "vitest";
import { schemaMismatch } from "../src/route/refusal.ts";

describe("schemaMismatch string length", () => {
  it("counts characters, not UTF-16 units", () => {
    expect(schemaMismatch("😀", { type: "string", minLength: 2 })).toContain("shorter than 2");
    expect(schemaMismatch("😀", { type: "string", maxLength: 1 })).toBeUndefined();
    expect(schemaMismatch("😀😀", { type: "string", maxLength: 1 })).toContain("longer than 1");
  });
  it("still bounds plain strings", () => {
    expect(schemaMismatch("ab", { type: "string", minLength: 3 })).toContain("shorter than 3");
    expect(schemaMismatch("abc", { type: "string", minLength: 3, maxLength: 3 })).toBeUndefined();
  });
});
