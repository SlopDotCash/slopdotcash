// spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history"
import { describe, expect, it } from "vitest";
import { stewardsOf } from "../src/screens/points/peopleRows.ts";

const project = (name: string, nodeId: string) => ({
  name,
  authority: { state: "verified" },
  steward: { github: { nodeId } },
});

describe("stewardsOf duplicate and blank rows", () => {
  it("lists each project once per steward and drops blank names and ids", () => {
    const projects = [project("Slop", "u-1"), project("Slop", "u-1"), project("  ", "u-1"), project("Eliza", "u-1"), project("Ghost", "  ")] as unknown as Parameters<typeof stewardsOf>[0];
    const stewards = stewardsOf(projects);
    expect(stewards.get("u-1")).toEqual(["Slop", "Eliza"]);
    expect(stewards.size).toBe(1);
  });
});
