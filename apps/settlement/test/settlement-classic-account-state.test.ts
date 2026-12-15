// spec/settlement/money.md, "Token-2022 admission permits only immutable metadata and immutable token ownership"
import { assert, describe, it } from "@effect/vitest";
import { readMint, readTokenAccount, TOKEN_PROGRAM } from "../src/kernels/token2022.ts";

const mintBytes = (): Uint8Array => {
  const bytes = new Uint8Array(82);
  bytes[44] = 6;
  bytes[45] = 1;
  return bytes;
};

const accountBytes = (state: number): Uint8Array => {
  const bytes = new Uint8Array(165);
  bytes[108] = state;
  return bytes;
};

describe("readTokenAccount classic account state", () => {
  it("refuses a classic token account that is not initialized", () => {
    const mint = readMint({ program: TOKEN_PROGRAM, bytes: mintBytes(), mint: new Uint8Array(32) });
    assert.strictEqual(mint.kind, "Classic");
    if (mint.kind !== "Classic") return;
    for (const state of [0, 2]) {
      const account = readTokenAccount({ mint, program: TOKEN_PROGRAM, bytes: accountBytes(state) });
      assert.strictEqual(account.kind, "Refused");
      if (account.kind === "Refused") assert.strictEqual(account.refusal.reason, "AccountNotInitialized");
    }
  });

  it("keeps an initialized classic token account", () => {
    const mint = readMint({ program: TOKEN_PROGRAM, bytes: mintBytes(), mint: new Uint8Array(32) });
    if (mint.kind !== "Classic") throw new Error("classic mint refused");
    assert.strictEqual(readTokenAccount({ mint, program: TOKEN_PROGRAM, bytes: accountBytes(1) }).kind, "TokenAccount");
  });
});
