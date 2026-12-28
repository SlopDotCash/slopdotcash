// spec/frontend/fundPool.md, "A balance known to be old asks for nothing"
import { afterEach, describe, expect, it, vi } from "vitest";
import { depositFinal, finalDepositOf } from "../src/screens/funding/pool/settledDeposit.ts";

describe("settled deposit vault key", () => {
  afterEach(() => vi.unstubAllGlobals());

  it(`a vault spelled with an uppercase 0X prefix is the same settled deposit (spec/frontend/fundPool.md, "A balance known to be old asks for nothing")`, () => {
    const values = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    });
    depositFinal({ network: "base-mainnet", vault: "0XAbC0000000000000000000000000000000000001" }, 10n, 25n, "0xabc");
    expect(finalDepositOf({ network: "base-mainnet", vault: "0xabc0000000000000000000000000000000000001" })).toMatchObject({ sentFree: 10n, liveFree: 25n, hash: "0xabc" });
    expect(finalDepositOf({ network: "base-mainnet", vault: "0XABC0000000000000000000000000000000000001" })).toMatchObject({ sentFree: 10n, liveFree: 25n });
    depositFinal({ network: "solana-mainnet", vault: "AbC111111111111111111111111111111111111111" }, 1n, 2n);
    expect(finalDepositOf({ network: "solana-mainnet", vault: "abc111111111111111111111111111111111111111" })).toBeUndefined();
    depositFinal({ network: "base-mainnet", vault: "0XNonHexVault" }, 3n, 4n);
    expect(finalDepositOf({ network: "base-mainnet", vault: "0xnonhexvault" })).toBeUndefined();
  });
});
