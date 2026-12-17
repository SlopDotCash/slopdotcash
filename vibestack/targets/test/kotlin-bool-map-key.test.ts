import { describe, expect, it } from "vitest";
import { ktDecodeExpr, ktEncodeExpr } from "../kotlin.ts";
describe("Kotlin boolean map keys", () => {
  const type = { kind: "map", key: { kind: "bool" }, value: { kind: "int64" } } as const;
  it("encodes keys as JSON object strings", () => {
    expect(ktEncodeExpr(type, "v")).toContain("_jsonStr(_k.toString())");
  });
  it("decodes a boolean key from its string form", () => {
    const decode = ktDecodeExpr(type, "raw");
    expect(decode).toContain("_k.toString().toBooleanStrictOrNull()");
    expect(decode).not.toContain("_k as? Boolean");
  });
  it("keeps string and integer key decoding", () => {
    expect(ktDecodeExpr({ kind: "map", key: { kind: "string" }, value: { kind: "bool" } }, "raw")).toContain("_k as? String");
    expect(ktDecodeExpr({ kind: "map", key: { kind: "int64" }, value: { kind: "bool" } }, "raw")).toContain("_asLong(_k)");
  });
});
