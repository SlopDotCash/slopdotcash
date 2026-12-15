import { describe, expect, it } from "vitest";
import { plain } from "../../gen/kinds.ts";

describe("plain", () => {
  it("map keys that collide as object keys are refused, not overwritten", () => {
    expect(() => plain({ "#map": [[1, "number"], ["1", "string"]] } as never, () => false)).toThrow(/collide/);
    expect(plain({ "#map": [[1, "number"], [2, "two"]] } as never, () => false)).toEqual({ 1: "number", 2: "two" });
  });
});
