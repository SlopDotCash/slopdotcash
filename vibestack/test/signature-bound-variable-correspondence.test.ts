import { describe, expect, it } from "vitest";
import { signatureOf } from "../units.ts";

const output = (effectVar: string) => ({
  modules: [{ name: "m", declarations: [{ id: 1, kind: "def", name: "f" }] }],
  types: { 1: { type: { kind: "var", name: "a" }, typeVariables: ["a", "b"] } },
  effects: { 1: { effect: { kind: "variable", name: effectVar }, effectVariables: ["a", "b"] } },
});

describe("signatureOf", () => {
  it("keeps a bound variable's identity across type and effect", () => {
    expect(signatureOf(output("a"), "m")).not.toBe(signatureOf(output("b"), "m"));
    expect(signatureOf(output("a"), "m")).toBe(signatureOf(output("a"), "m"));
  });
});
