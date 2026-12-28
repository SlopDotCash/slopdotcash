// spec/contracts/solanaPrize.md, "Anyone pays a committed award to the wallet of its actor's payable binding, at the version the caller names"
import { assert, describe, it } from "@effect/vitest";
import { type BindingAccount, payableBinding } from "../src/chain/solana/prize/accounts.ts";

const zero = "11111111111111111111111111111111" as BindingAccount["prize"];
const wallet = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" as BindingAccount["prize"];
const digest = `0x${"a".repeat(64)}` as BindingAccount["latest"]["claimDigest"];

const binding = (destination: BindingAccount["prize"]): BindingAccount => ({
  prize: wallet,
  actorId: 7n,
  latest: { destination, version: 1n, claimDigest: digest, activatesAt: 100n, cancelled: false },
  prior: { destination: zero, version: 0n, claimDigest: digest, activatesAt: 0n, cancelled: false },
  paidVersion: 0n,
  cancelCount: 0,
});

describe("solana prize payable binding destination", () => {
  it('refuses a payable binding naming the zero address, which no wallet can co-sign for (spec/contracts/solanaPrize.md, "Anyone pays a committed award to the wallet of its actor\'s payable binding, at the version the caller names")', () => {
    assert.strictEqual(payableBinding(binding(zero), 100n), undefined);
  });

  it('keeps a real wallet payable at its version (spec/contracts/solanaPrize.md, "Anyone pays a committed award to the wallet of its actor\'s payable binding, at the version the caller names")', () => {
    assert.deepStrictEqual(payableBinding(binding(wallet), 100n), { destination: wallet, version: 1n });
  });
});
