// spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history"
import { describe, expect, it } from "vitest";
import { stewardsOf } from "../src/screens/points/peopleRows.ts";

const project = (name: string, nodeId: string, state = "verified") =>
  ({ name, authority: { state }, steward: { github: { nodeId } } }) as never;

describe("the projects a steward is listed for", () => {
  it("names each project once, and skips blank names and ids", () => {
    const stewards = stewardsOf([
      project("Alpha", "node-1"),
      project("Alpha", "node-1"),
      project(" Beta ", "node-1"),
      project("   ", "node-1"),
      project("Gamma", "   "),
      project("Delta", "node-1", "pending"),
    ]);
    expect(stewards.get("node-1")).toEqual(["Alpha", "Beta"]);
    expect(stewards.size).toBe(1);
  });
});
