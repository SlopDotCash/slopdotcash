// spec/backend/accounts.md, "Public reads show only public open members and never publish anything"
import { describe, expect, it } from "vitest";
import { stewardsOf } from "../src/screens/points/peopleRows.ts";

const project = (name: unknown, nodeId: unknown, state = "verified") => ({
  name,
  authority: { state },
  steward: { github: { nodeId } },
});

describe("stewardsOf", () => {
  it("names each maintained project once and skips blank stewards and names", () => {
    const projects = [
      project("Engine", "U_1"),
      project("Engine", "U_1"),
      project("Docs", "U_1"),
      project("Ghost", ""),
      project("  ", "U_2"),
      project("Unverified", "U_3", "unverified"),
    ] as unknown as Parameters<typeof stewardsOf>[0];
    expect([...stewardsOf(projects)]).toEqual([["U_1", ["Engine", "Docs"]]]);
  });
});
