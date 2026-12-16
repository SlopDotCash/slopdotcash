// spec/slopbot/review.md, "Every call is free, attributed and accounted"
import { describe, expect, it } from "vitest";
import { rejectionDetail, schemaMismatch } from "../src/route/refusal.ts";

const schema = {
  type: "object",
  additionalProperties: false,
  required: ["tier", "reviews"],
  properties: {
    tier: { anyOf: [{ type: "string", enum: ["none", "small"] }, { type: "null" }] },
    reviews: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["duplicateOf"],
        properties: { duplicateOf: { anyOf: [{ type: "string" }, { type: "null" }] } },
      },
    },
  },
};

describe("a refused reply names the anyOf field that matched no allowed form", () => {
  it("reports a tier that is neither a tier string nor null", () => {
    expect(schemaMismatch({ tier: 123, reviews: [] }, schema)).toBe("field tier does not match any allowed form");
    expect(rejectionDetail({ tier: "huge", reviews: [] }, schema)).toBe("field tier does not match any allowed form");
  });

  it("reports a nested duplicateOf that is neither a string nor null", () => {
    expect(schemaMismatch({ tier: null, reviews: [{ duplicateOf: 456 }] }, schema)).toBe(
      "field reviews[0].duplicateOf does not match any allowed form",
    );
  });

  it("keeps matching replies matching, without echoing reply text", () => {
    expect(schemaMismatch({ tier: null, reviews: [{ duplicateOf: null }] }, schema)).toBeUndefined();
    expect(schemaMismatch({ tier: "small", reviews: [{ duplicateOf: "review-1" }] }, schema)).toBeUndefined();
    expect(rejectionDetail({ tier: 123, reviews: [] }, schema)).not.toContain("123");
  });

  it("applies oneOf, allOf and not the same way", () => {
    expect(schemaMismatch("x", { oneOf: [{ type: "string" }, { type: "string", minLength: 1 }] })).toBe(
      "the reply does not match exactly one allowed form",
    );
    expect(schemaMismatch(3, { allOf: [{ type: "number" }, { minimum: 5 }] })).toBe("the reply is below 5");
    expect(schemaMismatch("x", { not: { type: "string" } })).toBe("the reply matches a forbidden form");
    expect(schemaMismatch(3, { not: { type: "string" } })).toBeUndefined();
  });
});
