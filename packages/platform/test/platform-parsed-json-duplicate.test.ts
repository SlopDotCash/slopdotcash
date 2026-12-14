// spec/slopbot/workUnits.md, "A claim is one changed path in one commit and belongs to its first accepted carrier"
import { describe, expect, it } from "vitest";
import { parsedJson } from "../src/git/bytes.ts";

describe("parsed JSON", () => {
  it("refuses JSON naming one key twice", () => {
    expect(parsedJson('{"a":1,"a":2}')).toBeUndefined();
    expect(parsedJson('{"a":{"b":1,"b":2}}')).toBeUndefined();
    expect(parsedJson('{"a":1,"\\u0061":2}')).toBeUndefined();
    expect(parsedJson('[{"a":1},{"a":2}]')).toEqual({ value: [{ a: 1 }, { a: 2 }] });
    expect(parsedJson('{"a":"} , {","b":[1,2]}')).toEqual({ value: { a: "} , {", b: [1, 2] } });
  });
});
