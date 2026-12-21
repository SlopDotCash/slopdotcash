// spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"; spec/frontend/projections.md, "A monthly pool shows its amount only while its vaults fund the month, and a listing whose funding read failed says so"; spec/frontend/poolListing.md, "A project left out of the lists still opens by direct link and says why"; spec/frontend/projections.md, "Ordinary public payment rows require finalized evidence and a public account"; spec/frontend/projections.md, "Project visibility, collection and installation have separate predicates"; spec/frontend/views.md, "Suggested work lists the wanted issues first, unclaimed before taken, at most ten, and a failed wanted read leaves the suggestions as before"; spec/backend/intakeCap.md, "The lists leave a paused project out, its page says why, and a failed read lists it as before"; spec/backend/backlogRule.md, "The lists leave an out-of-rotation project out and its page says why"; spec/security/program.md, "Receipt terms come only from the open published revision"
import { describe, expect, it } from "vitest";
import { awardMonths } from "../src/screens/projects/summary.ts";

const cycle = (projectId: string, cycleId: string) => ({ projectId, cycleId, kind: "monthly-pool", contributors: [{}] });

describe("awardMonths", () => {
  it("names a month once when two cycles carry it", () => {
    const cycles = [cycle("charter", "2026-11"), cycle("charter", "2026-11"), cycle("charter", "2026-10")] as unknown as Parameters<typeof awardMonths>[0];
    expect(awardMonths(cycles, "charter")).toEqual(["2026-11", "2026-10"]);
  });

  it("still leaves another project out", () => {
    const cycles = [cycle("feed", "2026-11"), cycle("charter", "2026-10")] as unknown as Parameters<typeof awardMonths>[0];
    expect(awardMonths(cycles, "charter")).toEqual(["2026-10"]);
  });
});
