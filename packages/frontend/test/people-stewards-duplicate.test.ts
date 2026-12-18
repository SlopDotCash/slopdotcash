// spec/frontend/projections.md, "Monthly and lifetime standings sum the same accepted-work history"
import { describe, expect, it } from "vitest";
import { stewardsOf } from "../src/screens/points/peopleRows.ts";

describe("stewards of listed projects", () => {
  it("names a project once even when it is listed twice for the same steward", () => {
    const project = (name: string) => ({ name, authority: { state: "verified" }, steward: { github: { nodeId: "U_1" } } });
    expect(stewardsOf([project("Alpha"), project("Alpha"), project("Beta")])).toEqual(new Map([["U_1", ["Alpha", "Beta"]]]));
  });
});
