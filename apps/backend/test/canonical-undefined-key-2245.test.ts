// spec/backend/projects.md, "Owner revisions publish at once against the expected revision"
import { describe, expect, it } from "vitest";
import { canonical } from "../src/projects/owner/definition.ts";

describe("a canonical record with an undefined field", () => {
  it("drops the undefined field instead of reading it as null", () => {
    expect(canonical({ a: undefined, b: 1 })).toBe(canonical({ b: 1 }));
    expect(canonical({ a: undefined, b: 1 })).not.toBe(canonical({ a: null, b: 1 }));
    expect(canonical({ nested: { a: undefined } })).toBe(canonical({ nested: {} }));
  });

  it("still canonicalizes null fields and ordinary records as before", () => {
    expect(canonical({ a: null, b: 1 })).toBe('{"a":null,"b":1}');
    expect(canonical({ b: 1, a: "x" })).toBe('{"a":"x","b":1}');
    expect(canonical([1, null, "x"])).toBe('[1,null,"x"]');
  });
});
