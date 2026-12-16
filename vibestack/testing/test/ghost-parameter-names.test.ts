import { describe, expect, it } from "vitest";
import { parameterNames } from "../../prove.ts";

describe("parameterNames", () => {
  it("a ghost parameter is named like any other", () => {
    expect(parameterNames("ghost x: int, y: int, ghost z: bool")).toEqual(["x", "y", "z"]);
    expect(parameterNames("x: int, f: int -> int")).toEqual(["x", "f"]);
  });
});
