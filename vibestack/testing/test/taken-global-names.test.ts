import { describe, expect, it } from "vitest";
import { taken } from "../../gen.ts";

describe("taken", () => {
  it("keeps the globals the generated code reads for itself", () => {
    for (const name of ["BigInt", "WeakMap", "WeakSet", "Promise", "Object", "Set", "Map"]) {
      expect(taken(name)).toBe(true);
    }
    expect(taken("ledger")).toBe(false);
  });
});
