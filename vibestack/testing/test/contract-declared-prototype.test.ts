import { describe, expect, it } from "vitest";
import { contract, declared } from "../properties.ts";

describe("declared", () => {
  it("a prototype member is not a declared property", () => {
    const c = contract({ input: undefined as never, run: (value: number) => value, deterministic: true });
    expect(typeof declared(c).deterministic).toBe("function");
    expect(declared(c)["toString"]).toBeUndefined();
    expect(declared(c)["constructor"]).toBeUndefined();
  });
});
