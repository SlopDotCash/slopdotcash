import { describe, expect, it } from "vitest";
import { exactJsonIdentity } from "../src/value/proofs/manifest.ts";

describe("exactJsonIdentity overrides order", () => {
  it("reordering pnpm overrides keeps the identity, like top-level overrides", () => {
    expect(exactJsonIdentity('{"pnpm":{"overrides":{"b":"1","a":"2"}}}')).toBe(
      exactJsonIdentity('{"pnpm":{"overrides":{"a":"2","b":"1"}}}'),
    );
    expect(exactJsonIdentity('{"overrides":{"b":"1","a":"2"}}')).toBe(exactJsonIdentity('{"overrides":{"a":"2","b":"1"}}'));
    expect(exactJsonIdentity('{"dependencies":{"b":"1","a":"2"}}')).not.toBe(
      exactJsonIdentity('{"dependencies":{"a":"2","b":"1"}}'),
    );
    expect(exactJsonIdentity('{"pnpm":{"onlyBuiltDependencies":["b","a"]}}')).not.toBe(
      exactJsonIdentity('{"pnpm":{"onlyBuiltDependencies":["a","b"]}}'),
    );
  });
});
