// spec/contributor/evidence.md, "A signed receipt binds the exact disclosure and either no trace or the stored trace"
import { describe, expect, it } from "vitest";
import { policyJoin, type Join } from "../src/client/receipts/policy.ts";

const disclosure = { policyRevision: "r", licenseSha256: "a", inboundTermsSha256: "b", prizeRulesSha256: "c" };
const join = (over: Partial<Join>): Join => ({
  sameProject: true, v1Schema: false, acknowledged: true, acknowledgement: disclosure,
  startedAt: 20, completedAt: 30, active: true, activatedAt: 10, disclosed: disclosure,
  bindings: [{ disclosure, activatedAt: 5 }], ...over,
});

describe("policyJoin", () => {
  it("joins a well-timed receipt", () => {
    expect(policyJoin(join({}))).toBe("Joined");
  });

  it("does not join on non-finite times", () => {
    expect(policyJoin(join({ v1Schema: true, completedAt: Number.NaN, bindings: [] }))).toBe("LegacyAfterActivation");
    expect(policyJoin(join({ startedAt: Number.NaN }))).toBe("StartedBeforeActivation");
    expect(policyJoin(join({ bindings: [{ disclosure, activatedAt: Number.NaN }] }))).toBe("PinnedMismatch");
  });
});
