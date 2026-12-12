// spec/backend/accounts.md, "Public reads show only public open members and never publish anything"
import { describe, expect, it } from "vitest";
import { stewardsOf } from "../src/screens/points/peopleRows.ts";

type Project = Parameters<typeof stewardsOf>[0][number];

const project = (name: string): Project =>
  ({ name, authority: { state: "verified" }, steward: { github: { nodeId: "U_1" } } }) as unknown as Project;

describe("naming the projects a steward maintains", () => {
  it("names each project once, in registry order", () => {
    expect(stewardsOf([project("Tool"), project("Tool"), project("Other")]).get("U_1")).toEqual(["Tool", "Other"]);
  });
});
