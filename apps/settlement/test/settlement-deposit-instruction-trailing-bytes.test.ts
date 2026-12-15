// spec/settlement/solanaVaultDeposits.md, "A run reads newest first below the interval it resumes and above the covered position"
import { describe, expect, it } from "vitest";
import { DEPOSIT_TAGS, depositInstruction } from "../src/deposits/decode.ts";

const program = "11111111111111111111111111111111" as never;
const project = "22222222222222222222222222222222" as never;
const depositor = "33333333333333333333333333333333" as never;

function instruction(extraBytes: number) {
  const tag = DEPOSIT_TAGS[0]!;
  const data = new Uint8Array(16 + extraBytes);
  for (let index = 0; index < 8; index += 1) data[index] = Number.parseInt(tag.slice(index * 2, index * 2 + 2), 16);
  data[8] = 1;
  return { program, accounts: [depositor, project], data } as never;
}

describe("depositInstruction", () => {
  it("reads a deposit instruction carrying bytes past its amount as malformed", () => {
    expect(depositInstruction(instruction(1), program, project)).toEqual({ kind: "malformed", issue: "Unexpected deposit instruction" });
    expect(depositInstruction(instruction(8), program, project)).toEqual({ kind: "malformed", issue: "Unexpected deposit instruction" });
  });

  it("keeps the exact sixteen-byte instruction", () => {
    expect(depositInstruction(instruction(0), program, project)).toEqual({ kind: "decoded", value: { index: 0, depositor, amount: 1n } });
  });
});
