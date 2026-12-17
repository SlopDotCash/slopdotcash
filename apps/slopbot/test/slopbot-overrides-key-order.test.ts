import { describe, expect, it } from "vitest";
import { exactJsonIdentity } from "../src/value/proofs/manifest.ts";
describe("overrides key order",()=>{
  it("overrides with nested values identify alike in any key order",()=>{
    expect(exactJsonIdentity('{"overrides":{"b":{"x":"1"},"a":"2"}}')).toBe(exactJsonIdentity('{"overrides":{"a":"2","b":{"x":"1"}}}'));
    expect(exactJsonIdentity('{"overrides":{"a":"3"}}')).not.toBe(exactJsonIdentity('{"overrides":{"a":"2"}}'));
  });
});
