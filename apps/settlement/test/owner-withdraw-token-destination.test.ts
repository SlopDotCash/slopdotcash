// spec/settlement/ownerTransactions.md, "A request is reviewed against current authority and becomes a fixed plan"
import { describe, expect, it } from "vitest";
import { u64 } from "../src/chain/solana/bytes.ts";
import { type TokenProgram, tokenAccountAddress } from "../src/chain/solana/pda.ts";
import { fundingInstructions } from "../src/owner/ownerInstructions.ts";
import type { Address } from "@repo/platform/chain/solana";

const program = "11111111111111111111111111111111" as Address;
const project = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" as Address;
const owner = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL" as Address;
const wallet = "Sysvar1nstructions1111111111111111111111111" as Address;
const mint = "Ed25519SigVerify111111111111111111111111111" as Address;
const tokenProgram = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" as TokenProgram;

describe("owner funding instructions", () => {
  it("withdraws tokens to the owner token account it creates, not the payer wallet's", () => {
    const gross = u64(1n);
    if (gross === undefined) throw new Error("u64 fixture");
    const instructions = fundingInstructions({
      program,
      project,
      owner,
      asset: { kind: "Token", mint, tokenProgram: tokenProgram },
      operation: "withdraw",
      wallet,
      gross,
    });
    expect(instructions).toHaveLength(2);
    const created = instructions[0]?.accounts[1]?.key;
    const destination = instructions[1]?.accounts[4]?.key;
    expect(created).toBe(tokenAccountAddress(owner, mint, tokenProgram));
    expect(destination).toBe(created);
    expect(destination).not.toBe(tokenAccountAddress(wallet, mint, tokenProgram));
  });
});
