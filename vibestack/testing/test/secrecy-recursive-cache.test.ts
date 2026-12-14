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

function leakCheckThree(withSecret: boolean) {
  const secretType = { kind: "const", name: "SecretKey" };
  const aType = { kind: "const", name: "A" };
  const bType = { kind: "const", name: "B" };
  const cType = { kind: "const", name: "C" };
  const rec = (fields: Array<{ fieldName: string; fieldType: unknown }>) => ({
    kind: "rec",
    fields: { kind: "row", fields, other: { kind: "empty" } },
  });
  const typedefs = [
    { kind: "typedef", name: "SecretKey", type: { kind: "str" } },
    { kind: "typedef", name: "A", type: rec([{ fieldName: "b", fieldType: bType }, ...(withSecret ? [{ fieldName: "s", fieldType: secretType }] : [])]) },
    { kind: "typedef", name: "B", type: rec([{ fieldName: "c", fieldType: cType }]) },
    { kind: "typedef", name: "C", type: rec([{ fieldName: "a", fieldType: aType }]) },
  ];
  const inferredMap = new Map<number, unknown>([[1, aType], [2, bType], [3, { kind: "bool" }], [4, bType], [5, bType]]);
  const fun = {
    kind: "def",
    name: "leakEqThree",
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
      sig: () => ({ params: [{ name: "a", type: aType }, { name: "b", type: bType }], result: { kind: "bool" } }),
      inferred: (id: number) => inferredMap.get(id),
      where: (def: string) => `spec/sec.md:1 (${def})`,
      variants: new Set(),
    } as never,
    roles as never,
    typeWalks(typedefs as never, "sec"),
  );
}

describe("secrecy three-type recursive record cache", () => {
  it("taint propagates through an intermediate type, so B is not cached public", () => {
    // A is walked first: A.b.c.a is the provisional branch and A.s is secret.
    // B reaches the secret through C and A, so comparing two B values into a
    // public bool must be refused even though B was first reached inside A.
    expect(leakCheckThree(true)).toThrow(/secret/i);
    expect(leakCheckThree(false)).not.toThrow();
  });
});
