// spec/slopbot/review.md, "Every call is free, attributed and accounted"
import { describe, expect, it } from "vitest";
import { schemaMismatch } from "../src/route/refusal.ts";

describe("schema string length", () => {
  it("counts an astral character once", () => {
    expect(schemaMismatch("\u{1f600}", { type: "string", minLength: 2 })).toContain("shorter than 2");
    expect(schemaMismatch("\u{1f600}", { type: "string", maxLength: 1 })).toBeUndefined();
  });
  it("still bounds plain text by its characters", () => {
    expect(schemaMismatch("ab", { type: "string", minLength: 2, maxLength: 2 })).toBeUndefined();
    expect(schemaMismatch("abc", { type: "string", maxLength: 2 })).toContain("longer than 2");
  });
});
