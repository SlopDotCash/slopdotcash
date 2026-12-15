// spec/slopbot/review.md, "Every call is free, attributed and accounted"
import { describe, expect, it } from "vitest";
import { rejectionDetail, schemaMismatch } from "../src/route/refusal.ts";
const schema = {
  type: "object",
  additionalProperties: false,
  required: ["tier", "duplicateOf"],
  properties: {
    tier: {
      anyOf: [{ type: "string", enum: ["none", "small"] }, { type: "null" }],
    },
    duplicateOf: { anyOf: [{ type: "string" }, { type: "null" }] },
  },
};
describe("refusal detail for anyOf schema fields", () => {
  it("names a tier that matches no allowed form instead of calling it a stricter check", () => {
    expect(schemaMismatch({ tier: 3, duplicateOf: null }, schema)).toBe(
      "field tier does not match any allowed form",
    );
    expect(rejectionDetail({ tier: "huge", duplicateOf: null }, schema)).toBe(
      "field tier does not match any allowed form",
    );
    expect(schemaMismatch({ tier: "small", duplicateOf: 7 }, schema)).toBe(
      "field duplicateOf does not match any allowed form",
    );
  });
  it("keeps matching anyOf values, including null, mismatch-free", () => {
    expect(
      schemaMismatch({ tier: "small", duplicateOf: "review-1" }, schema),
    ).toBeUndefined();
    expect(
      schemaMismatch({ tier: null, duplicateOf: null }, schema),
    ).toBeUndefined();
  });
});
