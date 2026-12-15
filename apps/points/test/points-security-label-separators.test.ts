// spec/points/census.md, "Every retained item has a deterministic, fail-closed selection decision with all its reasons"
import { describe, expect, test } from "vitest";
import { hasSecurityLabel } from "../src/kernels/scoring/selection.ts";

const citation = 'spec/points/census.md, "Every retained item has a deterministic, fail-closed selection decision with all its reasons"';

describe(`security label separators (${citation})`, () => {
  test("colon and slash label styles still read as security labels", () => {
    expect(hasSecurityLabel(["security/critical"])).toBe(true);
    expect(hasSecurityLabel(["area/security"])).toBe(true);
    expect(hasSecurityLabel(["security: critical"])).toBe(true);
    expect(hasSecurityLabel(["cve/2026-1234"])).toBe(true);
    expect(hasSecurityLabel(["secret/leak"])).toBe(true);
    expect(hasSecurityLabel(["credential:leak"])).toBe(true);
  });

  test("ordinary and lookalike labels still read as before", () => {
    expect(hasSecurityLabel(["security"])).toBe(true);
    expect(hasSecurityLabel(["security-critical"])).toBe(true);
    expect(hasSecurityLabel(["type: security"])).toBe(true);
    expect(hasSecurityLabel(["securityx"])).toBe(false);
    expect(hasSecurityLabel(["insecurity"])).toBe(false);
    expect(hasSecurityLabel(["enhancement"])).toBe(false);
  });
});
