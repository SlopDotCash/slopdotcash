// spec/frontend/poolListing.md, "Home shows the listed Featured and Community projects once the funding read settles, Featured as cards and Community ten to a page"
import { describe, expect, it } from "vitest";
import { projectHref } from "../src/screens/home/listing.ts";

describe("project card address", () => {
  it("names an ordinary slug as before", () => {
    expect(projectHref({ slug: "slopdotcash" })).toBe("/projects/slopdotcash");
  });

  it("keeps a slug in one path segment", () => {
    expect(projectHref({ slug: "a b?x#y" })).toBe("/projects/a%20b%3Fx%23y");
    expect(projectHref({ slug: "../account" })).toBe("/projects/..%2Faccount");
    expect(projectHref({ slug: "a/security" })).toBe("/projects/a%2Fsecurity");
  });
});
