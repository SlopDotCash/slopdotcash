// spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms"
import { describe, expect, it } from "vitest";
import { parsePositiveMinor } from "../src/sponsors/amounts.ts";

describe("parsePositiveMinor whitespace", () => {
  it("reads a sponsor amount spelled with surrounding whitespace as the same amount", () => {
    expect(parsePositiveMinor("  12345\n")).toBe(12345n);
    expect(parsePositiveMinor("12345")).toBe(12345n);
    expect(parsePositiveMinor("   ")).toBeUndefined();
    expect(parsePositiveMinor(" 0 ")).toBeUndefined();
  });
});
