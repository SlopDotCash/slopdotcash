// spec/backend/projects.md, "Creation and stored-application publication record a paused revision 1"
import { describe, expect, it } from "vitest";
import { emptyProposal } from "../src/flows/projects/proposal.ts";
import { draftManifest } from "../src/screens/setup/proposal/manifest.ts";

function signedAt(value: string): unknown {
  const { manifest } = draftManifest({
    proposal: { ...emptyProposal, copyrightModel: "sponsor-owned", assignmentSignedAt: value },
    actor: undefined,
    valid: false,
    now: "2026-12-19T00:00:00.000Z",
  });
  const terms = manifest.terms as { assignment: { signedAt: string } };
  return terms.assignment.signedAt;
}

describe("draft manifest assignment signing time", () => {
  it("does not roll a nonexistent calendar day into the next month", () => {
    expect(signedAt("2026-02-30T10:00")).toBe("");
    expect(signedAt("2026-02-29T10:00")).toBe("");
  });

  it("keeps a real leap day as the UTC instant entered", () => {
    expect(signedAt("2024-02-29T10:00")).toBe("2024-02-29T10:00:00.000Z");
  });
});
