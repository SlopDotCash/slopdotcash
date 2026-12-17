import { describe, expect, it } from "vitest";
import { privateKeyToAccount } from "viem/accounts";
import { readSignedType2, signedType2, signingHash, type Type2Request } from "../src/chain/evm/transactions.ts";
describe("type2 priority over fee", () => {
  it("a signed transaction whose priority fee exceeds its fee cap does not read", async () => {
    const account = privateKeyToAccount(`0x${"11".repeat(32)}`);
    const base: Type2Request = {
      chainId: 8453, nonce: 0, gas: 21000n, maxFeePerGas: 10n, maxPriorityFeePerGas: 11n,
      to: "0x1111111111111111111111111111111111111111", value: 0n, data: "0x",
    };
    const sign = async (request: Type2Request) => {
      const signature = await account.sign({ hash: signingHash(request) });
      return signedType2(request, {
        r: `0x${signature.slice(2, 66)}` as const,
        s: `0x${signature.slice(66, 130)}` as const,
        yParity: signature.endsWith("1c") ? 1 : 0,
      });
    };
    expect(readSignedType2(await sign(base))).toBeUndefined();
    expect(readSignedType2(await sign({ ...base, maxPriorityFeePerGas: 10n }))?.sender).toBe(account.address.toLowerCase());
  });
});
