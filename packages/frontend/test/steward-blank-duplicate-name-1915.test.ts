// spec/backend/accounts.md, "Public reads show only public open members and never publish anything"
import { describe, expect, it } from "vitest";
import { stewardsOf } from "../src/screens/points/peopleRows.ts";

const project = (name: string, nodeId: string, state = "verified") => ({
  name,
  authority: { state },
  steward: { github: { nodeId } },
});

describe("steward project list", () => {
  it("lists each maintained project once and skips blank names and node ids", () => {
    const stewards = stewardsOf([
      project(" Engine ", "U_ada"),
      project("Engine", "U_ada"),
      project("Brain", "U_ada"),
      project("   ", "U_ada"),
      project("Ghost", "  "),
      project("Unverified", "U_ada", "pending"),
    ]);
    expect(stewards.size).toBe(1);
    expect(stewards.get("U_ada")).toEqual(["Engine", "Brain"]);
  });
});
