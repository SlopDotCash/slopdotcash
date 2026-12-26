// spec/backend/accounts.md, "Public reads show only public open members and never publish anything"
import type { RegistryProject } from "../src/reads/registry.vibe";
import { describe, expect, it } from "vitest";
import { stewardsOf } from "../src/screens/points/peopleRows.ts";

const project = (name: string, nodeId = "u1", state = "verified") =>
  ({ name, authority: { state }, steward: { github: { nodeId } } }) as unknown as RegistryProject;

describe("stewardsOf maintainer badge names", () => {
  it("lists each maintained project once and never a blank or padded name", () => {
    const stewards = stewardsOf([project("Slop"), project("Slop"), project("slop"), project("  "), project(" Eliza "), project("Fly", " u1 ")]);
    expect(stewards.get("u1")).toEqual(["Slop", "Eliza", "Fly"]);
    expect(stewards.size).toBe(1);
  });

  it("still requires a verified steward with a node id", () => {
    const stewards = stewardsOf([project("Slop", "u1", "pending"), project("Eliza", "  ")]);
    expect(stewards.size).toBe(0);
  });
});
