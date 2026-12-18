// spec/backend/accounts.md, "Public reads show only public open members and never publish anything"
import { describe, expect, it } from "vitest";
import { stewardsOf } from "../src/screens/points/peopleRows.ts";

const project = (name: unknown, nodeId: unknown) =>
  ({ name, authority: { state: "verified" }, steward: { github: { nodeId } } }) as never;

describe("stewardsOf", () => {
  it("names no steward for a blank identity or a blank project name", () => {
    expect([...stewardsOf([project("Alpha", ""), project("Beta", "   "), project("", "node-1"), project("   ", "node-2")])]).toEqual([]);
  });

  it("keeps a named steward, trimmed to the identity the directory looks up", () => {
    expect([...stewardsOf([project(" Alpha ", " node-1 "), project("Beta", "node-1")])]).toEqual([["node-1", ["Alpha", "Beta"]]]);
  });
});
