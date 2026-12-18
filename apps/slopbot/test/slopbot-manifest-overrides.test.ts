// spec/slopbot/valueEvidence.md, "Line counts come from the exact patch or from hash-verified file text, and must sum to the commit's totals"
import { describe, expect, it } from "vitest";
import { exactJsonIdentity } from "../src/value/proofs/manifest.ts";

describe("manifest overrides identity", () => {
  it("reads reordered string overrides as the same manifest, version selectors included", () => {
    const before = exactJsonIdentity('{"overrides":{"lodash@<4.17.21":"4.17.21","@scope/pkg":"1.0.0","react":"19.0.0"}}');
    const after = exactJsonIdentity('{"overrides":{"react":"19.0.0","@scope/pkg":"1.0.0","lodash@<4.17.21":"4.17.21"}}');
    expect(before).not.toBeNull();
    expect(after).toBe(before);
  });

  it("reads reordered pnpm overrides as the same manifest", () => {
    const before = exactJsonIdentity('{"pnpm":{"overrides":{"foo@<2":"1.0.0","bar":"2.0.0"}}}');
    const after = exactJsonIdentity('{"pnpm":{"overrides":{"bar":"2.0.0","foo@<2":"1.0.0"}}}');
    expect(before).not.toBeNull();
    expect(after).toBe(before);
  });

  it("still reads reordered ordinary and nested-object entries as different", () => {
    expect(exactJsonIdentity('{"scripts":{"a":"1","b":"2"}}')).not.toBe(exactJsonIdentity('{"scripts":{"b":"2","a":"1"}}'));
    expect(exactJsonIdentity('{"overrides":{"a":{"b":"1"},"c":"2"}}')).not.toBe(exactJsonIdentity('{"overrides":{"c":"2","a":{"b":"1"}}}'));
  });
});
