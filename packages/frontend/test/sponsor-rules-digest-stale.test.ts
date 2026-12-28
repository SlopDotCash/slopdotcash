// spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms"
import { describe, expect, it } from "vitest";
import { computedDigestStillApplies, digestAfterRulesTextEdit } from "../src/screens/public/sponsorRulesDigest.ts";

const computed = { text: "Rules v1", digest: "a".repeat(64) };

describe("sponsor rules digest staleness", () => {
  it("clears a computed digest when the rules text it came from is edited (spec/backend/sponsorProgrammes.md, \"A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms\")", () => {
    expect(digestAfterRulesTextEdit(computed, computed.digest, "Rules v2")).toBe("");
    expect(digestAfterRulesTextEdit(computed, computed.digest, "Rules v1")).toBe(computed.digest);
  });

  it("keeps a digest the sponsor typed by hand when the pasted text changes", () => {
    const manual = "b".repeat(64);
    expect(digestAfterRulesTextEdit(computed, manual, "Rules v2")).toBe(manual);
    expect(digestAfterRulesTextEdit(undefined, manual, "Rules v2")).toBe(manual);
  });

  it("refuses a digest that finished computing after the text changed", () => {
    expect(computedDigestStillApplies("Rules v1", "Rules v1")).toBe(true);
    expect(computedDigestStillApplies("Rules v1", "Rules v2")).toBe(false);
  });
});
