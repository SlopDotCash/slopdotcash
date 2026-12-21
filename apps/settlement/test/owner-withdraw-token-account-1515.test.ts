// spec/settlement/ownerTransactions.md, "A request is reviewed against current authority and becomes a fixed plan"
import { assert, describe, it } from "@effect/vitest";
import { type Address, TOKEN_PROGRAM } from "@repo/platform/chain/solanaWire";
import type { U64 } from "../src/chain/solana/bytes.ts";
import { tokenAccountAddress } from "../src/chain/solana/pda.ts";
import { fundingInstructions } from "../src/owner/ownerInstructions.ts";

const program = "Fg6PaFpoGXkYsidMpWTK6W2BeZ7FEfcYkg476zPFsLnS" as Address;
const project = "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin" as Address;
const owner = "4Nd1mBQtrMJVYVfKf2PJy9NZUZdTAsp7D4xWLs4gDB4T" as Address;
const wallet = "So11111111111111111111111111111111111111112" as Address;
const mint = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v" as Address;

describe("fundingInstructions token withdraw destination", () => {
  it('creates the token account it pays into when the signing wallet is not the owner (spec/settlement/ownerTransactions.md, "A request is reviewed against current authority and becomes a fixed plan")', () => {
    const instructions = fundingInstructions({
      program,
      project,
      owner,
      asset: { kind: "Token", mint, tokenProgram: TOKEN_PROGRAM },
      operation: "withdraw",
      wallet,
      gross: 1000n as U64,
    });
    assert.strictEqual(instructions.length, 2);
    const created = instructions[0]?.accounts[1]?.key;
    const destination = instructions[1]?.accounts[4]?.key;
    assert.strictEqual(created, tokenAccountAddress(owner, mint, TOKEN_PROGRAM));
    assert.strictEqual(destination, created);
  });

  it("still pays the same account when the wallet is the owner", () => {
    const instructions = fundingInstructions({
      program,
      project,
      owner,
      asset: { kind: "Token", mint, tokenProgram: TOKEN_PROGRAM },
      operation: "withdraw",
      wallet: owner,
      gross: 1000n as U64,
    });
    assert.strictEqual(instructions[1]?.accounts[4]?.key, tokenAccountAddress(owner, mint, TOKEN_PROGRAM));
  });
});
