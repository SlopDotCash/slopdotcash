// spec/settlement/money.md, "Token-2022 admission permits only immutable metadata and immutable token ownership"
import { describe, expect, it } from "vitest";
import { MINT_SIZE, readMint, TOKEN_PROGRAM } from "../src/kernels/token2022.ts";

const classicMint = () => {
  const bytes = new Uint8Array(MINT_SIZE);
  bytes[44] = 6;
  bytes[45] = 1;
  return bytes;
};

describe("readMint whitespace", () => {
  it("reads a classic mint whose program is spelled with surrounding whitespace", () => {
    expect(readMint({ program: ` ${TOKEN_PROGRAM}\n`, bytes: classicMint(), mint: new Uint8Array(32) })).toEqual({
      kind: "Classic",
      program: TOKEN_PROGRAM,
      decimals: 6,
    });
    expect(readMint({ program: TOKEN_PROGRAM, bytes: classicMint(), mint: new Uint8Array(32) })).toEqual({
      kind: "Classic",
      program: TOKEN_PROGRAM,
      decimals: 6,
    });
  });
  it("still refuses an unknown or blank program", () => {
    expect(readMint({ program: " NotAProgram ", bytes: classicMint(), mint: new Uint8Array(32) })).toEqual({
      kind: "Refused",
      refusal: { reason: "UnsupportedProgram" },
    });
    expect(readMint({ program: "   ", bytes: classicMint(), mint: new Uint8Array(32) })).toEqual({
      kind: "Refused",
      refusal: { reason: "UnsupportedProgram" },
    });
  });
});
