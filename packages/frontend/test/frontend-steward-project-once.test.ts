// spec/backend/accounts.md, "Public reads show only public open members and never publish anything"
import { describe, expect, it } from "vitest";
import { stewardsOf } from "../src/screens/points/peopleRows.ts";

const project = (name: string, nodeId: string) => ({ name, authority: { state: "verified" }, steward: { github: { nodeId } } });

describe("stewards", () => {
  it("lists a steward project once under a named steward", () => {
    const stewards = stewardsOf([project("a", "n1"), project("a", "n1"), project("", "n2"), project("b", ""), project("b", "n1")] as never);
    expect([...stewards]).toEqual([["n1", ["a", "b"]]]);
  });
});
