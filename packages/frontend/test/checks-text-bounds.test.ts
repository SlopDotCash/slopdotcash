// spec/slopbot/humanChecks.md, "Delivery is the browser report plus the checker's on-chain delivery of its digest, and the requester sees the report only after a matching delivery lands"
import { describe, expect, it } from "vitest";
import { checkDisputeReasonMaxLength, checkNotesMaxLength } from "../src/screens/checks/text.ts";

describe("human check text bounds", () => {
  it("matches the lengths the delivery and dispute routes accept", () => {
    expect(checkNotesMaxLength).toBe(20000);
    expect(checkDisputeReasonMaxLength).toBe(4000);
  });
});
