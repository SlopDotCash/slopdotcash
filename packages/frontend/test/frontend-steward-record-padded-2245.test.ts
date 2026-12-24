// spec/backend/accounts.md, "Public reads show only public open members and never publish anything"
import { describe, expect, it } from "vitest";
import { stewardsOf } from "../src/screens/points/peopleRows.ts";

const project = (state: string, nodeId: string, name: string) => ({ authority: { state }, steward: { github: { nodeId } }, name }) as never;

describe("steward record recording spelling", () => {
  it("names a padded steward the same as an ordinary one", () => {
    expect(stewardsOf([project(" Verified ", " node-1 ", " Eliza ")])).toEqual(new Map([["node-1", ["Eliza"]]]));
    expect(stewardsOf([project("verified", "node-1", "Eliza")])).toEqual(new Map([["node-1", ["Eliza"]]]));
  });

  it("still names nobody for an unverified or blank record", () => {
    expect(stewardsOf([project(" pending ", "node-1", "Eliza")]).size).toBe(0);
    expect(stewardsOf([project("verified", "  ", "Eliza")]).size).toBe(0);
    expect(stewardsOf([project("verified", "node-1", "  ")]).size).toBe(0);
  });
});
