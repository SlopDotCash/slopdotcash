import { describe, expect, it } from "vitest";
import { defines } from "../../review.ts";

describe("defines", () => {
  it("the variants of a generic datatype are names the rule defines", () => {
    const rule = { code: "type Box[a] =\n  | Full(a)\n  | Empty\n", defs: ["Box"] } as never;
    expect(defines(rule)).toEqual(["Box", "Full", "Empty"]);
    const plain = { code: "type Shape = Circle | Square\n", defs: ["Shape"] } as never;
    expect(defines(plain)).toEqual(["Shape", "Circle", "Square"]);
  });
});
