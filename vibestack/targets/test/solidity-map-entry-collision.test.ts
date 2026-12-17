import { describe, expect, it } from "vitest";
import { mapSolidityType, type TypeEmitContext } from "../../gen/solidity.ts";

type Json = Record<string, unknown>;

const str: Json = { kind: "str" };
const u256: Json = { kind: "const", name: "U256" };
const list = (elem: Json): Json => ({ kind: "list", elem });
const fun = (arg: Json, res: Json): Json => ({ kind: "fun", arg, res });

function makeContext(): TypeEmitContext {
  return {
    ir: {
      name: "Vault",
      typedefs: [],
      types: {
        resolve: (type: Json) => type,
        numericKind: (type: Json) => type.name === "U256" ? "U256" : undefined,
        typedef: () => { throw new Error("no typedefs in this fixture"); },
      },
    },
    plainEnums: new Set(),
    enumVariants: new Map(),
    helperStructs: new Map(),
    structFields: new Map(),
    taggedUnions: new Map(),
    emittedNamed: new Set(),
  } as unknown as TypeEmitContext;
}

describe("mapSolidityType helper structs", () => {
  it("does not reuse an entry struct whose key and value shapes differ", () => {
    const ctx = makeContext();
    const first = mapSolidityType(ctx, fun(str, list(u256)), "state.first");
    const second = mapSolidityType(ctx, fun(list(str), u256), "state.second");

    expect(first).toBe("StringUint256Entry[]");
    expect(second).toBe("StringUint256Entry2[]");
    expect(ctx.helperStructs.get("StringUint256Entry")).toContain("string key;");
    expect(ctx.helperStructs.get("StringUint256Entry")).toContain("uint256[] value;");
    expect(ctx.helperStructs.get("StringUint256Entry2")).toContain("string[] key;");
    expect(ctx.helperStructs.get("StringUint256Entry2")).toContain("uint256 value;");
    expect(ctx.structFields.get("StringUint256Entry2")?.map((field) => field.solType)).toEqual(["string[]", "uint256"]);
  });

  it("reuses the same entry struct for the same map shape", () => {
    const ctx = makeContext();
    expect(mapSolidityType(ctx, fun(str, list(u256)), "state.first")).toBe("StringUint256Entry[]");
    expect(mapSolidityType(ctx, fun(str, list(u256)), "state.again")).toBe("StringUint256Entry[]");
    expect(ctx.helperStructs.size).toBe(1);
  });
});
