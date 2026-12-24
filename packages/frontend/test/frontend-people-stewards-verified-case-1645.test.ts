import { describe, expect, it } from "vitest";
import { stewardsOf } from "../src/screens/points/peopleRows.ts";

describe("a steward recorded in another spelling", () => {
  it("still names its project under the trimmed node id", () => {
    const projects = [
      { authority: { state: " Verified " }, steward: { github: { nodeId: " U_1 " } }, name: " Alpha " },
      { authority: { state: "verified" }, steward: { github: { nodeId: "U_1" } }, name: "Beta" },
      { authority: { state: "pending" }, steward: { github: { nodeId: "U_2" } }, name: "Gamma" },
    ] as never;
    expect(stewardsOf(projects)).toEqual(new Map([["U_1", ["Alpha", "Beta"]]]));
  });
  it("still names nothing without a verified authority or a node id", () => {
    const projects = [
      { authority: { state: "retired" }, steward: { github: { nodeId: "U_3" } }, name: "Delta" },
      { authority: { state: "verified" }, steward: { github: { nodeId: "  " } }, name: "Epsilon" },
    ] as never;
    expect(stewardsOf(projects)).toEqual(new Map());
  });
});
