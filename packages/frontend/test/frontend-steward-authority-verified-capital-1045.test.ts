import { describe, expect, it } from "vitest";
import { stewardsOf } from "../src/screens/points/peopleRows.ts";

const project = (state: string) =>
  [{ authority: { state }, steward: { github: { nodeId: "node-1" } }, name: "engine" }] as never;

describe("a project authority recorded as Verified", () => {
  it("still lists its steward", () => {
    expect(stewardsOf(project("Verified")).get("node-1")).toEqual(["engine"]);
    expect(stewardsOf(project("verified")).get("node-1")).toEqual(["engine"]);
    expect(stewardsOf(project("pending")).get("node-1")).toBeUndefined();
    expect(stewardsOf(project("verified-ish")).get("node-1")).toBeUndefined();
  });
});
