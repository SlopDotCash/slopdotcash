import { describe, expect, it } from "vitest";
import { decodeMint, decodeTokenAccount } from "../src/chain/solanaWire.ts";

function extendedMint(firstType: number, secondType: number): Uint8Array {
  const data = new Uint8Array(178);
  data[165] = 1;
  data.set([firstType, 0, 2, 0, 1, 2, secondType, 0, 2, 0, 3, 4], 166);
  return data;
}

describe("Token-2022 extension decoding", () => {
  it('refuses a mint or token account that repeats one extension type instead of decoding both copies (spec/settlement/solanaScan.md, "Stale or partial work leaves the authoritative prefix intact")', () => {
    expect(decodeMint(extendedMint(7, 7))).toEqual({ kind: "malformed", issue: "duplicateExtension" });

    const account = extendedMint(7, 7);
    account[165] = 2;
    expect(decodeTokenAccount(account)).toEqual({ kind: "malformed", issue: "duplicateExtension" });

    const distinct = decodeMint(extendedMint(7, 8));
    expect(distinct.kind).toBe("decoded");
    if (distinct.kind === "decoded") {
      expect(distinct.value.extensions.map((extension) => extension.type)).toEqual([7, 8]);
    }
  });
});
