// spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history"
import { describe, expect, it } from "vitest";
import { payoutExclusionFor } from "../src/projections/projectView.ts";
// Legacy GitHub node id for user 123: base64 of "04:User123".
const nodeId = "MDQ6VXNlcjEyMw==";
const project = (patch: Record<string, string | null>) =>
  ({
    payoutExclusions: [{ actorId: "123", relationship: "owner", fromCycle: "2026-10", untilCycle: "2027-01", ...patch }],
  }) as never;
describe("payout exclusion recorded padded", () => {
  it("still excludes its actor for the cycle", () => {
    expect(payoutExclusionFor(project({}), "2026-12", nodeId)).toBe("owner");
    expect(payoutExclusionFor(project({ actorId: " 123 ", relationship: " owner ", fromCycle: " 2026-10 ", untilCycle: " 2027-01 " }), "2026-12", nodeId)).toBe("owner");
    expect(payoutExclusionFor(project({}), " 2026-12 ", ` ${nodeId} `)).toBe("owner");
    expect(payoutExclusionFor(project({ untilCycle: null }), "2026-12", nodeId)).toBe("owner");
  });
  it("still leaves other actors and cycles outside the exclusion payable", () => {
    expect(payoutExclusionFor(project({ actorId: " 999 " }), "2026-12", nodeId)).toBeNull();
    expect(payoutExclusionFor(project({}), "2026-09", nodeId)).toBeNull();
    expect(payoutExclusionFor(project({}), "2027-01", nodeId)).toBeNull();
  });
});
