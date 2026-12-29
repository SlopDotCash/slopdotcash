// spec/app/index.md, "Each address names exactly one route kind, and an address that names none is unknown"
import { describe, expect, it } from "vitest";
import { feeRoute } from "../src/screens/fee/record.ts";

describe("a fee address names a pull request only under a GitHub login", () => {
  it("names a pull request under a login GitHub can have (spec/app/index.md, \"Each address names exactly one route kind, and an address that names none is unknown\")", () => {
    expect(feeRoute("acme-org", "widgets", "12")).toEqual({ owner: "acme-org", repo: "widgets", number: 12 });
    expect(feeRoute("a", "widgets", "12")).toEqual({ owner: "a", repo: "widgets", number: 12 });
    expect(feeRoute("a".repeat(39), "widgets", "12")).toEqual({ owner: "a".repeat(39), repo: "widgets", number: 12 });
  });

  it("names no pull request under a login ending in a hyphen (spec/app/index.md, \"Each address names exactly one route kind, and an address that names none is unknown\")", () => {
    expect(feeRoute("acme-", "widgets", "12")).toBeUndefined();
    expect(feeRoute("a-", "widgets", "12")).toBeUndefined();
  });

  it("names no pull request under a login with consecutive hyphens (spec/app/index.md, \"Each address names exactly one route kind, and an address that names none is unknown\")", () => {
    expect(feeRoute("acme--org", "widgets", "12")).toBeUndefined();
    expect(feeRoute("a--b", "widgets", "12")).toBeUndefined();
  });

  it("names no pull request under a login GitHub cannot have (spec/app/index.md, \"Each address names exactly one route kind, and an address that names none is unknown\")", () => {
    expect(feeRoute("-acme", "widgets", "12")).toBeUndefined();
    expect(feeRoute("a".repeat(40), "widgets", "12")).toBeUndefined();
  });
});
