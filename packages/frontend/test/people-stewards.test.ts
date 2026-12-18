// spec/backend/accounts.md, "Public reads show only public open members and never publish anything"
import { describe, expect, it } from "vitest";
import { stewardsOf } from "../src/screens/points/peopleRows.ts";

const project = (name: string, nodeId: string) => ({
  name,
  authority: { state: "verified" },
  steward: { github: { nodeId } },
});

describe("stewardsOf", () => {
  it("names a steward's project once when the registry lists it twice", () => {
    const stewards = stewardsOf([
      project("Charter", "U_1"),
      project("Charter", "U_1"),
      project("Feed", "U_1"),
      project("Charter", "U_2"),
    ]);
    expect(stewards.get("U_1")).toEqual(["Charter", "Feed"]);
    expect(stewards.get("U_2")).toEqual(["Charter"]);
  });
});
