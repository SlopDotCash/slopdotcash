import { describe, expect, it } from "vitest";
import { typescript } from "../../gen/typescript.ts";

const source = {
  header: ["// generated"], typedefs: [], vals: [], funs: [],
  sig: () => ({ params: [], result: { kind: "bool" } }),
  typeOf: () => ({ kind: "bool" }), doc: () => "", local: (n: string) => n,
  source: "spec.qnt", module: "spec",
} as never;
const roles = (stateType: unknown) => ({
  stateType,
  transitions: [{ name: "set", params: [{ name: "type", type: { kind: "str" } }], guard: undefined, guardParams: [], emits: false }],
  always: [], sometimes: [], steps: [], leadsTo: [], laws: [], opaques: [],
  sender: undefined, output: undefined, refines: undefined, admits: undefined, subsets: [], checks: [],
}) as never;
const types = {
  tsType: () => "string", declaration: () => "", declared: () => "string",
  parsers: () => ({ parse: () => "undefined", lines: () => [], readsLegacyMapKeys: false }),
  hasWideInt: () => false,
} as never;
const print = {
  prepare: () => {}, proof: false, constant: () => "true", body: () => ["return true;"],
  usesBigInt: false, helpers: new Set(), lookups: [], nthOrs: [], removeAts: [], unions: [], typings: [],
} as never;

describe("typescript transition type parameter", () => {
  it("rejects a carried parameter that would overwrite the event tag", () => {
    expect(() => typescript(source, roles({ kind: "const", name: "State" }), types, print, (w) => w))
      .toThrow('transition set in spec.qnt has a parameter named "type"');
  });
  it("does not reject the name where no event type is generated", () => {
    expect(typescript(source, roles(undefined), types, print, (w) => w)).toContain("// generated");
  });
});
