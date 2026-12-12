// spec/settlement/money.md, "Token-2022 admission permits only immutable metadata and immutable token ownership"
import { describe, expect, it } from "vitest";
import { readMint, readRefusalMessage, TOKEN_2022_PROGRAM, TOKEN_PROGRAM } from "../src/kernels/token2022.ts";

const citation = 'spec/settlement/money.md, "Token-2022 admission permits only immutable metadata and immutable token ownership"';

const mint = new Uint8Array(32).fill(0x2a);
const classicMint = (decimals: number) => {
  const bytes = new Uint8Array(82);
  bytes[44] = decimals;
  bytes[45] = 1;
  return bytes;
};

describe("solana mint decimals", () => {
  it(`a mint decimals byte above the bound every other reader uses is refused (${citation})`, () => {
    for (const decimals of [37, 100, 255]) {
      const read = readMint({ program: TOKEN_PROGRAM, bytes: classicMint(decimals), mint });
      expect(read.kind).toBe("Refused");
      if (read.kind === "Refused") expect(readRefusalMessage(read.refusal)).toBe("Mint decimals exceed the admitted bound");
      const extended = new Uint8Array(165);
      extended.set(classicMint(decimals));
      expect(readMint({ program: TOKEN_2022_PROGRAM, bytes: extended, mint }).kind).toBe("Refused");
    }
  });

  it(`decimals within the bound still read (${citation})`, () => {
    for (const decimals of [0, 6, 9, 18, 36]) {
      expect(readMint({ program: TOKEN_PROGRAM, bytes: classicMint(decimals), mint })).toMatchObject({ kind: "Classic", decimals });
    }
  });
});
