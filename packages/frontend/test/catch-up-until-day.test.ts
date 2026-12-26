// spec/backend/backlogRule.md, "The lists leave an out-of-rotation project out and its page says why"
import { describe, expect, it } from "vitest";
import { projectBacklogNotice } from "../src/screens/projects/summary.ts";

const merge = { status: "Current", value: new Map() } as unknown as Parameters<typeof projectBacklogNotice>[1];

function project(catchUpUntil: string) {
  return {
    id: "engine",
    status: "active",
    record: { slopbot: { catchUpUntil } },
    reward: { kind: "points-only" },
    securityBounty: undefined,
  } as unknown as Parameters<typeof projectBacklogNotice>[0];
}

describe("catch-up pause end day", () => {
  it("names the end of a pause ending on a day that exists, leap day included", () => {
    expect(projectBacklogNotice(project("2027-02-28T00:00:00.000Z"), merge, Date.parse("2027-01-01T00:00:00.000Z"))).toContain("Feb 28, 2027");
    expect(projectBacklogNotice(project("2024-02-29T00:00:00.000Z"), merge, Date.parse("2024-01-01T00:00:00.000Z"))).toContain("Feb 29, 2024");
  });

  it("names no rolled-over date for a pause ending on a day that does not exist", () => {
    for (const catchUpUntil of ["2027-02-30T00:00:00.000Z", "2027-04-31T00:00:00.000Z", "2027-02-29T00:00:00.000Z"]) {
      expect(projectBacklogNotice(project(catchUpUntil), merge, Date.parse("2027-01-01T00:00:00.000Z"))).toBeUndefined();
    }
  });
});
