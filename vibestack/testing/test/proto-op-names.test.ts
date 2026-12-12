import { describe, expect, it } from "vitest";
import { printer, type Scope } from "../../gen/print.ts";

// A spec may define a pure def named after an Object.prototype member
// (`toString`, `constructor`, ...): the name is not reserved (gen.ts TAKEN
// does not list it). The printer must read such a call as the definition it
// names, not as a binary or set operator found through the prototype chain.
describe("a definition named after an Object.prototype member", () => {
  const scope = {
    types: {
      resolve: (t: unknown) => t,
      isScalar: () => true,
      isWideInt: () => false,
      tagged: () => false,
      ownerOf: () => ({ type: {} }),
      typeName: () => "T",
      tsType: () => "number",
      named: () => undefined,
    },
    inferred: () => ({ kind: "const", name: "int" }),
    importedConstantType: () => undefined,
    ref: (n: string) => n,
    helper: (w: string) => w,
    bind: (n: string) => n,
    variants: new Set<string>(),
    definitions: new Set(["toString", "constructor", "valueOf", "hasOwnProperty", "addUp"]),
    simulatorOnly: new Set<string>(),
    proof: false,
  } as unknown as Scope;
  const call = (op: string) => ({
    kind: "app",
    opcode: op,
    id: 1,
    args: [
      { kind: "int", value: 1, id: 2 },
      { kind: "int", value: 2, id: 3 },
    ],
  });

  it("prints as a call to the definition, like any other name", () => {
    const p = printer(scope);
    for (const op of ["toString", "constructor", "valueOf", "hasOwnProperty", "addUp"]) {
      expect(p.ex(call(op) as never)).toBe(`${op}(1, 2)`);
    }
  });

  it("still prints a real binary operator as an operator", () => {
    expect(printer(scope).ex(call("iadd") as never)).toContain("1 + 2");
  });
});
