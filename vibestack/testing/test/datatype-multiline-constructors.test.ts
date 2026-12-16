import { describe, expect, it } from "vitest";
import { declaredNames } from "../../prove.ts";

describe("declaredNames", () => {
  it("constructors of a datatype written over several lines are declared names", () => {
    const names = declaredNames("datatype Shape =\n  | Circle(r: real)\n  | Square\n\nlemma Done() {}\n");
    expect([...names].sort()).toEqual(["Circle", "Done", "Shape", "Square"]);
    expect([...declaredNames("datatype Shape = Circle | Square\n")].sort()).toEqual(["Circle", "Shape", "Square"]);
  });
});
