// spec/backend/projects.md, "An external prize opens through self-service with its rules, its event window and its founder's pledge, before the event starts"
import { describe, expect, it } from "vitest";
import { emptyProposal } from "../src/flows/projects/proposal.ts";
import { parseUtcInstant } from "../src/screens/setup/proposal/form.ts";
import { draftManifest } from "../src/screens/setup/proposal/manifest.ts";

describe("parseUtcInstant calendar day", () => {
  it.each([
    "2026-02-30T10:00",
    "2026-02-29T10:00",
    "2026-04-31T10:00",
    "2026-02-30T10:00:00.000Z",
  ])("rejects the nonexistent calendar day %j instead of rolling into the next month", (value) => {
    expect(parseUtcInstant(value)).toBeUndefined();
  });

  it.each([
    ["2024-02-29T10:00", "2024-02-29T10:00:00.000Z"],
    ["2026-12-01T00:00", "2026-12-01T00:00:00.000Z"],
    ["2026-12-15T00:00:30", "2026-12-15T00:00:30.000Z"],
    ["2026-12-01T00:00:00.000Z", "2026-12-01T00:00:00.000Z"],
  ])("keeps the valid UTC instant %j", (value, expected) => {
    expect(parseUtcInstant(value)).toBe(expected);
  });
});

describe("draft manifest repository description (run275)", () => {
  it("does not split a surrogate pair at the 500 character cut", () => {
    const goal = `${"a".repeat(499)}\u{1F600} tail`;
    const { manifest } = draftManifest({
      proposal: { ...emptyProposal, goal },
      actor: undefined,
      valid: false,
      now: "2026-12-13T00:00:00.000Z",
    });
    const repositories = manifest.repositories as ReadonlyArray<{ readonly description: string }>;
    expect(repositories[0]?.description).toBe("a".repeat(499));
  });
});
