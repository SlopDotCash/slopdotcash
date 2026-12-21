// spec/backend/accounts.md, "Public reads show only public open members and never publish anything"; spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history"; spec/points/profiles.md, "A missing issue history is recorded as a coverage gap, never as zero"
import { describe, expect, it } from "vitest";
import { stewardsOf } from "../src/screens/points/peopleRows.ts";

const project = (name: string) =>
  ({ name, authority: { state: "verified" }, steward: { github: { nodeId: "U1" } } }) as unknown as Parameters<typeof stewardsOf>[0][number];

describe("stewardsOf", () => {
  it("names a steward project once however often it is listed", () => {
    const stewards = stewardsOf([project("Charter"), project(" Charter "), project("  "), project("Feed")]);
    expect(stewards.get("U1")).toEqual(["Charter", "Feed"]);
  });

  it("still leaves an unverified project out", () => {
    const unverified = { name: "Charter", authority: { state: "pending" }, steward: { github: { nodeId: "U1" } } } as unknown as Parameters<typeof stewardsOf>[0][number];
    expect(stewardsOf([unverified]).get("U1")).toBeUndefined();
    expect(stewardsOf([project("Charter")]).get("U1")).toEqual(["Charter"]);
  });
});
