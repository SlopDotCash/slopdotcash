// spec/security/terms.md, "Paid terms carry their split, funding policy, eligibility class and asset"
import { describe, expect, it } from "vitest";
import { afterApproval, textLimits } from "../src/screens/security/settings/editor.ts";

describe("security editor recording spelling", () => {
  it("shows a padded security editor field the same as an ordinary one", () => {
    expect(textLimits(" excludedFindings " as never)).toEqual(textLimits("excludedFindings"));
    expect(textLimits(" safeHarbor " as never).maxLength).toBe(4000);
    expect(afterApproval({ existing: { terms: { fundingPolicy: " After-Approval " } } } as never)).toBe(true);
  });

  it("still shows an ordinary security editor field as before", () => {
    expect(textLimits("excludedFindings").required).toBe(false);
    expect(textLimits("disclosure").required).toBe(true);
    expect(afterApproval({ existing: undefined } as never)).toBe(true);
    expect(afterApproval({ existing: { terms: { fundingPolicy: "upfront" } } } as never)).toBe(false);
  });
});
