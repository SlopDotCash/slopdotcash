import { describe, expect, it } from "vitest";
import { computeIdlHash, normalizeToCodama } from "../solana-idl.ts";

const idlWith = (type: unknown) => ({
  instructions: [{ name: "run", accounts: [], args: [{ name: "value", type }] }],
});

describe("Anchor IDL fixed arrays", () => {
  it("keeps the array length in the normalized type and the IDL hash", () => {
    const four = normalizeToCodama(idlWith({ array: ["u16", 4] }));
    const eight = normalizeToCodama(idlWith({ array: ["u16", 8] }));
    expect(four.program.instructions[0]?.arguments[0]?.type).toEqual({
      kind: "arrayTypeNode",
      item: { kind: "numberTypeNode", format: "u16" },
      count: { kind: "fixedCountNode", value: 4 },
    });
    expect(computeIdlHash(idlWith({ array: ["u16", 4] }))).not.toBe(computeIdlHash(idlWith({ array: ["u16", 8] })));
    expect(eight.program.instructions[0]?.arguments[0]?.type.count?.value).toBe(8);
    expect(normalizeToCodama(idlWith({ array: ["u8", 32] })).program.instructions[0]?.arguments[0]?.type).toEqual({
      kind: "fixedSizeTypeNode",
      size: 32,
      type: { kind: "bytesTypeNode" },
    });
    expect(normalizeToCodama(idlWith({ vec: "u16" })).program.instructions[0]?.arguments[0]?.type).toEqual({
      kind: "arrayTypeNode",
      item: { kind: "numberTypeNode", format: "u16" },
    });
  });
});
