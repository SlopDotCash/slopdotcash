// spec/settlement/solanaVaultDeposits.md, "A run reads newest first below the interval it resumes and above the covered position"
import { assert, describe, it } from "@effect/vitest";
import type { Address } from "@repo/platform/chain/solanaWire";
import { DEPOSIT_TAGS, depositInstruction } from "../src/deposits/decode.ts";

const program = "11111111111111111111111111111111" as Address;
const depositor = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" as Address;
const project = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL" as Address;

function instruction(extra: ReadonlyArray<number>) {
  const tag = DEPOSIT_TAGS[0] ?? "";
  const data = new Uint8Array([...tag.match(/../gu) ?? []].map((pair) => Number.parseInt(pair, 16)).concat([5, 0, 0, 0, 0, 0, 0, 0], extra));
  return { program, accounts: [depositor, project], data };
}

describe("solana deposit instruction", () => {
  it("decodes the exact discriminator and amount", () => {
    assert.deepStrictEqual(depositInstruction(instruction([]), program, project), {
      kind: "decoded",
      value: { index: 0, depositor, amount: 5n },
    });
  });

  it("refuses trailing bytes after the amount", () => {
    assert.deepStrictEqual(depositInstruction(instruction([0xff]), program, project), {
      kind: "malformed",
      issue: "Unexpected deposit instruction",
    });
  });
});
