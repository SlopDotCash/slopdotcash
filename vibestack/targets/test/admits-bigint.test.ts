import { describe, expect, it } from "vitest";
import { subsets } from "../../gen/admits.ts";

const types = {
  resolve: (t: { kind: string }) => (t.kind === "const" ? { kind: "sum" } : t),
  fields: () => [{ fieldName: "Open" }, { fieldName: "Closed" }],
  tagged: () => false,
  typedef: () => ({ name: "Phase" }),
} as never;
const sig = () => ({ params: [{ name: "p", type: { kind: "const", name: "Phase" } }], result: { kind: "bool" } });
const eq = (a: unknown, b: unknown) => ({ kind: "app", opcode: "eq", args: [a, b] });
const name = (n: string) => ({ kind: "name", name: n });
const int = (value: bigint) => ({ kind: "int", value });
const predicate = (called: string, variant: string, a: bigint, b: bigint) => ({
  name: called,
  expr: { expr: { kind: "app", opcode: "and", args: [eq(name("p"), name(variant)), eq(int(a), int(b))] } },
});

describe("subsets", () => {
  it("does not read two different big integers as one", () => {
    const funs = [predicate("isOpen", "Open", 9007199254740993n, 9007199254740992n)];
    expect(subsets(funs as never, [], new Set(["Open", "Closed"]), sig as never, () => true, types)).toEqual([]);
  });

  it("still narrows on a predicate that holds", () => {
    const funs = [predicate("isClosed", "Closed", 2n, 2n)];
    const found = subsets(funs as never, [], new Set(["Open", "Closed"]), sig as never, () => true, types);
    expect(found.map((s) => [s.name, s.held])).toEqual([["ClosedPhase", ["Closed"]]]);
  });
});
