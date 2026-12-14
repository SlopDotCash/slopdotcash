import { describe, expect, it } from "vitest";
import { checkSecrets } from "../../gen/secrecy.ts";
import { typeWalks } from "../../gen/types.ts";

const roles = {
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
};

function leakCheck(withSecret: boolean) {
  const secretType = { kind: "const", name: "SecretKey" };
  const rType = { kind: "const", name: "R" };
  const xType = { kind: "const", name: "X" };
  const rec = (fields: Array<{ fieldName: string; fieldType: unknown }>) => ({
    kind: "rec",
    fields: { kind: "row", fields, other: { kind: "empty" } },
  });
  const typedefs = [
    { kind: "typedef", name: "SecretKey", type: { kind: "str" } },
    { kind: "typedef", name: "R", type: rec([{ fieldName: "x", fieldType: xType }, ...(withSecret ? [{ fieldName: "s", fieldType: secretType }] : [])]) },
    { kind: "typedef", name: "X", type: rec([{ fieldName: "r", fieldType: rType }]) },
  ];
  const inferredMap = new Map<number, unknown>([[1, rType], [2, xType], [3, { kind: "bool" }], [4, xType], [5, xType]]);
  const fun = {
    kind: "def",
    name: "leakEq",
    qualifier: "puredef",
    expr: {
      kind: "lambda",
      params: [{ id: 1, name: "a" }, { id: 2, name: "b" }],
      expr: { id: 3, kind: "app", opcode: "eq", args: [{ id: 4, kind: "name", name: "b" }, { id: 5, kind: "name", name: "b" }] },
    },
  };
  return () => checkSecrets(
    {
      funs: [fun],
      vals: [],
      sig: () => ({ params: [{ name: "a", type: rType }, { name: "b", type: xType }], result: { kind: "bool" } }),
      inferred: (id: number) => inferredMap.get(id),
      where: (def: string) => `spec/sec.md:1 (${def})`,
      variants: new Set(),
    } as never,
    roles as never,
    typeWalks(typedefs as never, "sec"),
  );
}

describe("secrecy recursive record cache", () => {
  it("a mutually recursive type reached through its partner still contains the secret", () => {
    // R is walked first (parameter a), X nested inside it; X.r.s is secret, so
    // comparing two X values into a public bool must be refused.
    expect(leakCheck(true)).toThrow(/secret/i);
    expect(leakCheck(false)).not.toThrow();
  });
});
