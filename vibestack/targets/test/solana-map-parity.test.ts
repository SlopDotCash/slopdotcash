import { describe, expect, it } from "vitest";
import { checkMetaKindParity } from "../solana.ts";
import type { CodamaParityIssue, CodamaTypeNode } from "../solana-idl.ts";

const target = {
  subject: "settle.balances",
  unboundedCode: "arg-unbounded-int" as const,
  mismatchCode: "arg-type-mismatch" as const,
};

function check(kind: string, node: unknown): CodamaParityIssue[] {
  const issues: CodamaParityIssue[] = [];
  checkMetaKindParity(kind, node as CodamaTypeNode, new Map(), target, issues);
  return issues;
}

describe("checkMetaKindParity maps", () => {
  it("reports a map argument whose IDL type is not a map", () => {
    const issues = check("Map[str, U64]", { kind: "booleanTypeNode" });
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ code: "arg-type-mismatch", subject: "settle.balances" });
  });

  it("checks map key and value types", () => {
    const matching = {
      kind: "mapTypeNode",
      key: { kind: "stringTypeNode" },
      value: { kind: "numberTypeNode", format: "u64" },
    };
    expect(check("Map[str, U64]", matching)).toEqual([]);

    const wrongValue = { ...matching, value: { kind: "booleanTypeNode" } };
    const issues = check("Map[str, U64]", wrongValue);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ code: "arg-type-mismatch", subject: "settle.balances.value" });
  });

  it("checks a map nested in a list and keeps list controls working", () => {
    expect(check("List[Map[str, U64]]", {
      kind: "arrayTypeNode",
      item: { kind: "booleanTypeNode" },
    })).toHaveLength(1);
    expect(check("List[U64]", {
      kind: "arrayTypeNode",
      item: { kind: "numberTypeNode", format: "u64" },
    })).toEqual([]);
  });
});
