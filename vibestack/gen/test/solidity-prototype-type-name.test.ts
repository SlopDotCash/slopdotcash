import { describe, expect, it } from "vitest";
import { resolveBoundedInt, resolveSpecialStr } from "../solidity.ts";
const ir = { typedefs: [{ name: "toString", base: "toString", type: { kind: "str" } }], types: { numericKind: () => undefined } } as never;
describe("Solidity builtin type tables", () => {
  it("does not resolve inherited Object members as builtin types", () => {
    expect(resolveBoundedInt(ir, { kind: "const", name: "toString" } as never)).toBeUndefined();
    expect(resolveSpecialStr(ir, { kind: "const", name: "toString" } as never)).toBeUndefined();
    expect(resolveBoundedInt(ir, { kind: "const", name: "constructor" } as never)).toBeUndefined();
  });
  it("still resolves real builtin names", () => {
    expect(resolveBoundedInt(ir, { kind: "const", name: "U64" } as never)).toBe("uint64");
    expect(resolveSpecialStr(ir, { kind: "const", name: "Address" } as never)).toBe("address");
  });
});
