import { describe, expect, it } from "vitest";
import { buildSolanaMessage } from "../src/submissionFee/solanaProgram.ts";
const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const addressOf = (value: number) => {
  let rest = BigInt(value);
  let encoded = "";
  while (rest > 0n) { encoded = alphabet[Number(rest % 58n)] + encoded; rest /= 58n; }
  return encoded.padStart(32, "1");
};
describe("solana message key overflow", () => {
  it("a message naming more account keys than an index can hold does not build", () => {
    const keys = Array.from({ length: 260 }, (_, index) => ({ pubkey: addressOf(index + 2), isSigner: false, isWritable: false }));
    const instruction = { programId: addressOf(9999), keys, data: new Uint8Array(0) };
    expect(buildSolanaMessage(addressOf(1), addressOf(8888), [instruction])).toBeUndefined();
    expect(buildSolanaMessage(addressOf(1), addressOf(8888), [{ ...instruction, keys: keys.slice(0, 4) }])).toBeDefined();
  });
});
