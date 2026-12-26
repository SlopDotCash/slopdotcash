// spec/backend/listing.md, "A restricted project is closed on every public route and a paused one stays listed"
import { describe, expect, it } from "vitest";
import { stewardsOf } from "../src/screens/points/peopleRows.ts";

const project = (name: string, listingTier: string, status: string) =>
  ({ name, listingTier, status, authority: { state: "verified" }, steward: { github: { nodeId: "U1" } } }) as unknown as Parameters<typeof stewardsOf>[0][number];

describe("stewardsOf listing tier", () => {
  it("names only listed projects under their steward, keeping paused ones", () => {
    const stewards = stewardsOf([
      project("RetiredProj", "retired", "paused"),
      project("RestrictedProj", "retired", "paused"),
      project("PausedProj", "community", "paused"),
      project("ActiveProj", "community", "active"),
      project("FeaturedProj", "featured", "active"),
    ]);
    expect(stewards.get("U1")).toEqual(["PausedProj", "ActiveProj", "FeaturedProj"]);
  });
});
