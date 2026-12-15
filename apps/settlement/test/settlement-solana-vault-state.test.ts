// spec/contracts/solanaEscrow.md, "The vault holds exactly the free, reserved and accrued funds plus uncredited transfers, above its rent reserve"
import { describe, expect, it } from "vitest";
import { type Account, type Address, TOKEN_PROGRAM, publicKey } from "@repo/platform/chain/solanaWire";
import { decodeVault } from "../src/chain/solana/accounts.ts";

const citation = 'spec/contracts/solanaEscrow.md, "The vault holds exactly the free, reserved and accrued funds plus uncredited transfers, above its rent reserve"';

const program = "Fg6PaFpoGXkYsidMpWTK6W2BeZ7FEfcYkg476zPFsLnS" as Address;
const project = "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin" as Address;
const mint = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" as Address;

const vaultAccount = (state: number): Account => {
  const data = new Uint8Array(165);
  data.set(publicKey(mint) ?? new Uint8Array(), 0);
  data.set(publicKey(project) ?? new Uint8Array(), 32);
  new DataView(data.buffer).setBigUint64(64, 1_000_000n, true);
  data[108] = state;
  return { owner: TOKEN_PROGRAM, lamports: 2_039_280n, data, executable: false };
};

describe("solana vault token account state", () => {
  it(`only an initialized vault token account decodes as held funds (${citation})`, () => {
    expect(decodeVault(vaultAccount(1), { program, project, mint })).toMatchObject({ kind: "decoded", value: { kind: "Token", token: { amount: 1_000_000n, state: 1 } } });
    for (const state of [0, 2, 3, 255]) {
      expect(decodeVault(vaultAccount(state), { program, project, mint })).toEqual({ kind: "malformed", issue: "wrongState" });
    }
  });
});
