import { describe, expect, it } from "vitest";
import { emitSolidityModule } from "../../gen/solidity.ts";
import type { ModuleIR } from "../types.ts";

describe("Solidity map entry structs", () => {
  it("keeps colliding sanitized entry names apart by key and value type", () => {
    const u8 = { kind: "const", name: "U8" };
    const str = { kind: "str" };
    const record = { kind: "rec" };
    const typedefs = [
      { name: "U8", base: "U8", type: { kind: "int" } },
      { name: "BytesToName", type: { kind: "fun", arg: { kind: "list", elem: u8 }, res: str } },
      { name: "ByteToNames", type: { kind: "fun", arg: u8, res: { kind: "list", elem: str } } },
      { name: "BytesToNameAgain", type: { kind: "fun", arg: { kind: "list", elem: u8 }, res: str } },
      { name: "Uint8StringEntry2", type: record },
    ];
    const ir = {
      name: "MapEntries",
      source: "spec/map-entries.md",
      imports: [],
      typeOnly: [],
      links: [],
      localTypedefs: typedefs,
      typedefs,
      vals: [],
      funs: [],
      consts: [],
      roles: {
        stateType: undefined,
        transitions: [],
        always: [],
        sometimes: [],
        steps: [],
        leadsTo: [],
        laws: [],
        opaques: [],
        sender: undefined,
        output: undefined,
        refines: undefined,
        admits: undefined,
        subsets: [],
        checks: [],
      },
      types: {
        resolve: (type: unknown) => type,
        tagged: () => false,
        fields: (type: unknown) => type === record ? [{ fieldName: "flag", fieldType: { kind: "bool" } }] : [],
        payload: () => undefined,
        numericKind: () => undefined,
        typedef: (name: string) => typedefs.find((def) => def.name === name),
        named: () => undefined,
        shape: (type: unknown) => JSON.stringify(type),
      },
      inferred: () => undefined,
      typeOf: () => str,
      sig: () => ({ params: [], result: str }),
      origin: () => undefined,
      variants: new Set(),
      localNames: new Set(),
      cameFrom: new Map(),
      simulatorOnly: new Set(),
    } as unknown as ModuleIR;

    const { interfaceContent } = emitSolidityModule(ir);
    expect(interfaceContent).toContain("    struct Uint8StringEntry {\n        uint8[] key;\n        string value;\n    }");
    expect(interfaceContent).toContain("    struct Uint8StringEntry3 {\n        uint8 key;\n        string[] value;\n    }");
    expect(interfaceContent).toContain("    struct Uint8StringEntry2 {\n        bool flag;\n    }");
    expect(interfaceContent.match(/struct Uint8StringEntry\d* \{/g)).toHaveLength(3);
  });
});
