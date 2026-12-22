// spec/contributor/evidence.md, "A signed receipt binds the exact disclosure and either no trace or the stored trace"
import { describe, expect, it } from "vitest";
import { pinnedIndex, sameDisclosure } from "../src/client/receipts/policy.ts";

const disclosure = { policyRevision: "rev-1", licenseSha256: "aa", inboundTermsSha256: "bb", prizeRulesSha256: "cc" };

describe("policy disclosure recording spelling", () => {
  it("matches a padded policy disclosure like an ordinary one", () => {
    const padded = { policyRevision: " rev-1 ", licenseSha256: " AA ", inboundTermsSha256: " BB ", prizeRulesSha256: " CC " };
    expect(sameDisclosure(disclosure, padded)).toBe(true);
    expect(pinnedIndex([{ disclosure, activatedAt: 1 }], " rev-1 ")).toBe(0);
    expect(pinnedIndex([{ disclosure: padded, activatedAt: 1 }], "rev-1")).toBe(0);
  });

  it("still matches an ordinary policy disclosure as before", () => {
    expect(sameDisclosure(disclosure, disclosure)).toBe(true);
    expect(sameDisclosure(disclosure, { ...disclosure, licenseSha256: "dd" })).toBe(false);
    expect(pinnedIndex([{ disclosure, activatedAt: 1 }], "rev-2")).toBe(-1);
  });
});
