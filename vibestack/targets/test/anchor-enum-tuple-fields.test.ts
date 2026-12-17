import { describe, expect, it } from "vitest";
import { normalizeAnchorEnumVariants } from "../solana-idl.ts";

describe("normalizeAnchorEnumVariants", () => {
  it("keeps tuple variant field types instead of dropping them", () => {
    const [variant] = normalizeAnchorEnumVariants([{ name: "Moved", fields: ["u64", { vec: "u8" }] }]);
    expect(variant?.struct?.fields).toEqual([
      { kind: "structFieldTypeNode", name: "0", type: { kind: "numberTypeNode", format: "u64" } },
      { kind: "structFieldTypeNode", name: "1", type: { kind: "arrayTypeNode", item: { kind: "numberTypeNode", format: "u8" } } },
    ]);
  });
  it("keeps named variant fields as they were", () => {
    const [variant] = normalizeAnchorEnumVariants([{ name: "Named", fields: [{ name: "amount", type: "u64" }] }]);
    expect(variant?.struct?.fields?.[0]).toEqual({
      kind: "structFieldTypeNode",
      name: "amount",
      type: { kind: "numberTypeNode", format: "u64" },
    });
  });
});
