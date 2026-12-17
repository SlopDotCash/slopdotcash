import { describe, expect, it } from "vitest";
import { unwrapCodamaType, type CodamaTypeNode } from "../solana-idl.ts";

describe("unwrapCodamaType", () => {
  it("follows a defined-type chain longer than twelve links", () => {
    const defined = new Map<string, CodamaTypeNode>();
    for (let i = 0; i < 20; i++) defined.set(`T${i}`, { kind: "definedTypeLinkNode", name: `T${i + 1}` });
    defined.set("T20", { kind: "numberTypeNode", format: "u64" });
    expect(unwrapCodamaType({ kind: "definedTypeLinkNode", name: "T0" }, defined))
      .toEqual({ kind: "numberTypeNode", format: "u64" });
    const cycle = new Map<string, CodamaTypeNode>([
      ["A", { kind: "definedTypeLinkNode", name: "B" }],
      ["B", { kind: "definedTypeLinkNode", name: "A" }],
    ]);
    expect(unwrapCodamaType({ kind: "definedTypeLinkNode", name: "A" }, cycle).kind).toBe("definedTypeLinkNode");
  });
});
