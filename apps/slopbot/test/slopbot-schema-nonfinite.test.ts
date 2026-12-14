// spec/slopbot/review.md, "Every call is free, attributed and accounted"
import { describe, expect, it } from "vitest";
import { schemaMismatch } from "../src/route/refusal.ts";

describe("schemaMismatch", () => {
  it("accepts a finite number inside its bounds", () => {
    expect(schemaMismatch(5, { type: "number", minimum: 0, maximum: 10 })).toBeUndefined();
  });

  it("refuses a non-finite number instead of passing every bound", () => {
    expect(schemaMismatch(Number.NaN, { type: "number", minimum: 0, maximum: 10 })).toBe("the reply is not a finite number");
    expect(schemaMismatch(Number.POSITIVE_INFINITY, { type: "number" })).toBe("the reply is not a finite number");
    expect(schemaMismatch({ score: Number.NEGATIVE_INFINITY }, { type: "object", properties: { score: { type: "number" } } })).toBe("field score is not a finite number");
  });
});
