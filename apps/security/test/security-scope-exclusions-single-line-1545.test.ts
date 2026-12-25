import { describe, expect, it } from "vitest";
import { scopeExclusions } from "../src/program/manifest.ts";

describe("security scope exclusions single-line reading", () => {
  it("reads one recorded exclusion line as that exclusion", () => {
    expect(scopeExclusions({ scope: { excludedFindings: ["rate limits"] } })).toEqual({ excludedFindings: ["rate limits"] });
    expect(scopeExclusions({ scope: { excludedFindings: "rate limits" } })).toEqual({ excludedFindings: ["rate limits"] });
    expect(scopeExclusions({ scope: { excludedFindings: "" } })).toEqual({});
    expect(scopeExclusions({ scope: { excludedFindings: [42] } })).toEqual({});
    expect(scopeExclusions({})).toEqual({});
  });
});
