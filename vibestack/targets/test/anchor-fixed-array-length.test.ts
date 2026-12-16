import { describe, expect, it } from "vitest";
import { computeIdlHash, describeCodamaType, normalizeToCodama } from "../solana-idl.ts";

const idl = (type: unknown) => ({
  metadata: { name: "program" },
  instructions: [{ name: "go", accounts: [], args: [{ name: "value", type }] }],
});

describe("Anchor fixed byte arrays", () => {
  it("keep their length when normalized to Codama", () => {
    const fixed32 = normalizeToCodama(idl({ array: ["u8", 32] })).program.instructions[0]!.arguments[0]!.type;
    const fixed64 = normalizeToCodama(idl({ array: ["u8", 64] })).program.instructions[0]!.arguments[0]!.type;
    const bytes = normalizeToCodama(idl("bytes")).program.instructions[0]!.arguments[0]!.type;
    expect(fixed32).toEqual({ kind: "fixedSizeTypeNode", type: { kind: "bytesTypeNode" }, size: 32 });
    expect(describeCodamaType(fixed32)).toBe("bytes[32]");
    expect(bytes).toEqual({ kind: "bytesTypeNode" });
    expect(computeIdlHash(idl({ array: ["u8", 32] }))).not.toBe(computeIdlHash(idl({ array: ["u8", 64] })));
    expect(fixed64.size).toBe(64);
  });
});
