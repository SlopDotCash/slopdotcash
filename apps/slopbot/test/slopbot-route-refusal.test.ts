// spec/slopbot/review.md, "Every call is free, attributed and accounted"
import { describe, expect, it } from "vitest";
import { schemaMismatch } from "../src/route/refusal.ts";

const assessment = {
  type: "object",
  additionalProperties: false,
  required: ["tier", "reviews"],
  properties: {
    tier: { anyOf: [{ type: "string", enum: ["none", "micro"] }, { type: "null" }] },
    reviews: {
      type: "array",
      items: {
        type: "object",
        properties: {
          duplicateOf: { anyOf: [{ type: "string" }, { type: "null" }] },
        },
      },
    },
  },
};

describe("schema mismatch description", () => {
  it("names a field that matches no anyOf form, without echoing its value", () => {
    expect(schemaMismatch({ tier: 3, reviews: [] }, assessment)).toBe("field tier does not match any allowed form");
    expect(schemaMismatch({ tier: "huge", reviews: [] }, assessment)).toBe("field tier does not match any allowed form");
    expect(schemaMismatch({ tier: null, reviews: [{ duplicateOf: 7 }] }, assessment)).toBe(
      "field reviews[0].duplicateOf does not match any allowed form",
    );
  });

  it("accepts a field that matches one anyOf form", () => {
    expect(schemaMismatch({ tier: null, reviews: [{ duplicateOf: null }] }, assessment)).toBeUndefined();
    expect(schemaMismatch({ tier: "micro", reviews: [{ duplicateOf: "review-1" }] }, assessment)).toBeUndefined();
  });

  it("counts string length in code points, as JSON Schema does", () => {
    expect(schemaMismatch("\u{1f600}", { type: "string", minLength: 2 })).toBe("the reply is shorter than 2 characters");
    expect(schemaMismatch("\u{1f600}\u{1f600}", { type: "string", minLength: 2, maxLength: 2 })).toBeUndefined();
    expect(schemaMismatch("\u{1f600}\u{1f600}", { type: "string", maxLength: 1 })).toBe("the reply is longer than 1 characters");
  });
});
