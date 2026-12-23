// spec/frontend/presentation.md, "Setup presents Project, Rewards and Review with both skill previews"
import { describe, expect, it } from "vitest";
import { contributionLabel, contributionLabels, isSkillRuleField } from "../src/screens/setup/fields/contribution.ts";

describe("contribution field recording spelling", () => {
  it("names a padded contribution field the same as an ordinary one", () => {
    expect(contributionLabel(" security_contact ")).toEqual(contributionLabels.securityContact);
    expect(contributionLabel("Required-Tests")).toEqual(contributionLabels.requiredTests);
    expect(isSkillRuleField(" closure_policy ")).toBe(true);
    expect(isSkillRuleField("Approved Scope")).toBe(false);
  });

  it("still names an ordinary contribution field as before", () => {
    expect(contributionLabel("approvedScope")).toEqual(contributionLabels.approvedScope);
    expect(isSkillRuleField("maintainerNotes")).toBe(true);
    expect(contributionLabel("mystery")).toBeUndefined();
    expect(isSkillRuleField("")).toBe(false);
  });
});
