// spec/app/index.md, "An old address opens the page that replaced it"
import { describe, expect, test } from "vitest";
import { canonicalAddress, pathTo } from "../src/address.ts";

describe("replaced address dot segments", () => {
  test('Keep a dot segment in a replaced address from collapsing its path (spec/app/index.md, "An old address opens the page that replaced it")', () => {
    expect(pathTo(["projects", ".."])).toBe("/projects/%2E%2E");
    expect(pathTo(["."])).toBe("/%2E");
    expect(pathTo(["projects", "a.b", "funding"])).toBe("/projects/a.b/funding");
    expect(canonicalAddress("/projects/%2e%2e/funding", "", "")).toBe("/projects/%2E%2E#funding");
    expect(canonicalAddress("/projects/%2e/awards", "", "")).toBe("/projects/%2E#monthly-awards");
  });
});
