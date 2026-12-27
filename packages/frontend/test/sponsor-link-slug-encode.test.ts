// spec/frontend/fundPool.md, "A sponsor's link carries a number of months, and the page works the amount out"
import { describe, expect, it } from "vitest";
import { sponsorLink } from "../src/screens/funding/pool/sponsorLink.ts";

describe("sponsorLink", () => {
  it("keeps the slug in one path segment so the months query survives", () => {
    expect(sponsorLink("a/b?x=1#y", 3)).toBe("/projects/a%2Fb%3Fx%3D1%23y/fund?months=3");
    expect(sponsorLink("plain-slug", 1)).toBe("/projects/plain-slug/fund?months=1");
  });
});
