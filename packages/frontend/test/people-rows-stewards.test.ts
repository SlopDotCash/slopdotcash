// spec/backend/accounts.md, "Public reads show only public open members and never publish anything"
import { describe, expect, it } from "vitest";
import { stewardsOf } from "../src/screens/points/peopleRows.ts";

const project = (nodeId: string, name: string): Parameters<typeof stewardsOf>[0][number] =>
  ({ authority: { state: "verified" }, steward: { github: { nodeId } }, name }) as unknown as Parameters<typeof stewardsOf>[0][number];

describe("stewardsOf", () => {
  it("names each stewarded project once and skips unnamed stewards and projects", () => {
    const stewards = stewardsOf([project("", "Alpha"), project("U1", "Beta"), project("U1", "Beta"), project("U1", ""), project("U1", "Gamma")]);
    expect([...stewards.entries()]).toEqual([["U1", ["Beta", "Gamma"]]]);
  });
});
