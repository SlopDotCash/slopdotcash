// spec/slopbot/review.md, "Every call is free, attributed and accounted"
import { describe, expect, it } from "vitest";
import { schemaMismatch } from "../src/route/refusal.ts";

describe("a reply on an exclusive schema bound", () => {
  it("names the exclusive bound it sits on or past", () => {
    expect(schemaMismatch(5, { type: "number", exclusiveMinimum: 5 })).toContain("at or below 5");
    expect(schemaMismatch(4, { type: "number", exclusiveMinimum: 5 })).toContain("at or below 5");
    expect(schemaMismatch(10, { type: "number", exclusiveMaximum: 10 })).toContain("at or above 10");
    expect(schemaMismatch(11, { type: "number", exclusiveMaximum: 10 })).toContain("at or above 10");
  });

  it("still matches strictly inside an exclusive bound and on an inclusive bound", () => {
    expect(schemaMismatch(6, { type: "number", exclusiveMinimum: 5 })).toBeUndefined();
    expect(schemaMismatch(9, { type: "number", exclusiveMaximum: 10 })).toBeUndefined();
    expect(schemaMismatch(5, { type: "number", minimum: 5 })).toBeUndefined();
    expect(schemaMismatch(10, { type: "number", maximum: 10 })).toBeUndefined();
    expect(schemaMismatch(4, { type: "number", minimum: 5 })).toContain("below 5");
  });
});
