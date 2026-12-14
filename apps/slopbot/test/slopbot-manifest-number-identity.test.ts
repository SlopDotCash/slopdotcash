// spec/slopbot/valueEvidence.md, "Line counts come from the exact patch or from hash-verified file text, and must sum to the commit's totals"
import { describe, expect, it } from "vitest";
import { exactJsonIdentity } from "../src/value/proofs/manifest.ts";

describe("exactJsonIdentity number spellings", () => {
  it("reads one number in its exponent, fraction, and plain spellings as one identity", () => {
    const identity = exactJsonIdentity('{"a":100}');
    for (const source of ['{"a":1e2}', '{"a":100.0}', '{"a":100.00}', '{"a":10e1}', '{"a":0.1e3}']) {
      expect(exactJsonIdentity(source), source).toBe(identity);
    }
    expect(exactJsonIdentity('{"a":1.50}')).toBe(exactJsonIdentity('{"a":15e-1}'));
    expect(exactJsonIdentity('{"a":-0}')).toBe(exactJsonIdentity('{"a":0}'));
    expect(exactJsonIdentity('{"a":9007199254740993}')).not.toBe(exactJsonIdentity('{"a":9007199254740992}'));
  });

  it("keeps different numbers, strings, and literals distinct", () => {
    expect(exactJsonIdentity('{"a":101}')).not.toBe(exactJsonIdentity('{"a":100}'));
    expect(exactJsonIdentity('{"a":"100"}')).not.toBe(exactJsonIdentity('{"a":100}'));
    expect(exactJsonIdentity('{"a":true}')).not.toBe(exactJsonIdentity('{"a":1}'));
    expect(exactJsonIdentity('{"a":1,"a":1}')).toBeNull();
  });
});
