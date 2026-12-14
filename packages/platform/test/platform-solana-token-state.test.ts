import { describe, expect, it } from "vitest";
import { decodeMint, decodeTokenAccount } from "../src/chain/solanaWire.ts";

describe("solana token state bytes", () => {
  it("refuses mint initialized and token-account state bytes outside their enums", () => {
    const mint = (initialized: number) => {
      const data = new Uint8Array(82);
      data[44] = 6;
      data[45] = initialized;
      return decodeMint(data);
    };
    expect(mint(0)).toMatchObject({ kind: "decoded", value: { initialized: false } });
    expect(mint(1)).toMatchObject({ kind: "decoded", value: { initialized: true } });
    expect(mint(2)).toEqual({ kind: "malformed", issue: "invalidState" });
    expect(mint(255)).toEqual({ kind: "malformed", issue: "invalidState" });

    const account = (state: number) => {
      const data = new Uint8Array(165);
      data[108] = state;
      return decodeTokenAccount(data);
    };
    expect(account(0)).toMatchObject({ kind: "decoded", value: { state: 0 } });
    expect(account(1)).toMatchObject({ kind: "decoded", value: { state: 1 } });
    expect(account(2)).toMatchObject({ kind: "decoded", value: { state: 2 } });
    expect(account(3)).toEqual({ kind: "malformed", issue: "invalidState" });
  });
});
