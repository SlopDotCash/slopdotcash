// spec/backend/projects.md, "Administrators hold, delist, change the steward or place a project"
import { describe, expect, it } from "vitest";
import { skillBound, skillErrors, skillStarted } from "../src/screens/admin/editor.ts";

const skill = (pad: (value: string) => string) => ({
  [pad("approvedScope")]: "abc",
  [pad("contributionGuide")]: "Read the guide first.",
}) as never;
const padded = (value: string) => ` ${value} `;
const plain = (value: string) => value;

describe("contribution skill field recording spelling", () => {
  it("bounds the approved scope asked for padded the same as ordinarily", () => {
    expect(skillBound(" approvedScope " as never)).toEqual(skillBound("approvedScope"));
    expect(skillBound("ApprovedScope" as never)).toEqual({ short: "6–2000 characters", full: "6 to 2000 characters" });
    expect(skillBound(" contributionGuide " as never)).toEqual({ short: "Up to 2000 characters", full: "Up to 2000 characters" });
  });

  it("checks a skill recorded under padded field names the same as an ordinary one", () => {
    expect(skillStarted(skill(padded))).toBe(true);
    expect(skillErrors(skill(padded))).toEqual(skillErrors(skill(plain)));
    expect(skillErrors(skill(plain)).approvedScope).toBe(true);
    expect(skillErrors(skill(plain)).contributionGuide).toBe(false);
    expect(skillStarted({ " approvedScope ": "   " } as never)).toBe(false);
    expect(Object.values(skillErrors({} as never)).some(Boolean)).toBe(false);
  });
});
