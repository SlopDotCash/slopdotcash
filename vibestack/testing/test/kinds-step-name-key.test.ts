import { describe, expect, it } from "vitest";
import { strings } from "../../kinds.ts";

describe("instance strings", () => {
  it("includes record keys, so a step named as a key is seen", () => {
    expect(strings({ byStep: { chargeCard: 1 } })).toContain("chargeCard");
  });
  it("still includes values", () => {
    expect(strings({ owner: "chargeCard" })).toContain("chargeCard");
  });
});
