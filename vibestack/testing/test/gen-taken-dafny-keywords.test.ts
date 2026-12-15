import { describe, expect, it } from "vitest";
import { taken } from "../../gen.ts";

describe("taken", () => {
  it("a Dafny keyword is a name a spec may not bind", () => {
    for (const name of ["lemma", "predicate", "datatype", "ensures", "requires", "forall", "while", "module"]) {
      expect(taken(name)).toBe(true);
    }
    expect(taken("balance")).toBe(false);
    expect(taken("class")).toBe(true);
  });
});
