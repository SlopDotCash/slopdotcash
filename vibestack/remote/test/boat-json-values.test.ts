import { describe, expect, it } from "vitest";
import { jsonValues } from "../boat.ts";

describe("jsonValues", () => {
  it("reads pretty JSON after noise and concatenated objects", () => {
    expect(jsonValues('starting\n{\n  "state": "running",\n  "note": "a } brace"\n}\n')).toEqual([{ state: "running", note: "a } brace" }]);
    expect(jsonValues('{"a":1}{"b":2}')).toEqual([{ a: 1 }, { b: 2 }]);
    expect(jsonValues('{"a":1}\n{"b":2}')).toEqual([{ a: 1 }, { b: 2 }]);
  });
});
