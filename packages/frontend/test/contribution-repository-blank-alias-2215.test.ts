// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"; spec/frontend/projections.md, "A monthly pool shows its amount only while its vaults fund the month, and a listing whose funding read failed says so"; spec/frontend/poolListing.md, "A project left out of the lists still opens by direct link and says why"; spec/frontend/projections.md, "Ordinary public payment rows require finalized evidence and a public account"; spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates"; spec/frontend/views.md, "Suggested work lists the wanted issues first, unclaimed before taken, at most ten, and a failed wanted read leaves the suggestions as before"; spec/backend/intakeCap.md, "The lists leave a paused project out, its page says why, and a failed read lists it as before"; spec/backend/backlogRule.md, "The lists leave an out-of-rotation project out and its page says why"; spec/security/program.md, "Receipt terms come only from the open published revision"
import { describe, expect, it } from "vitest";
import { contributionRepository } from "../src/screens/projects/summary.ts";

const project = (aliases: ReadonlyArray<string> | undefined) =>
  ({ repositories: [{ id: "owner/repo", aliases }] }) as unknown as Parameters<typeof contributionRepository>[0];

describe("contributionRepository", () => {
  it("falls back past a blank trailing alias and trims a padded one", () => {
    expect(contributionRepository(project(["  "]))).toBe("owner/repo");
    expect(contributionRepository(project(["old/repo", " "]))).toBe("old/repo");
    expect(contributionRepository(project([" new/repo "]))).toBe("new/repo");
  });

  it("still names the repository id when there is no alias", () => {
    expect(contributionRepository(project(undefined))).toBe("owner/repo");
    expect(contributionRepository(project(["alias/repo"]))).toBe("alias/repo");
  });
});
