// spec/settlement/vaultDeposits.md, "A record row is a positive amount of one finalized deposit event"
import { describe, expect, it } from "vitest";
import { DEPOSIT_TAGS, depositInstruction } from "../src/deposits/decode.ts";

const program = "11111111111111111111111111111111" as never;
const project = "22222222222222222222222222222222" as never;
const depositor = "33333333333333333333333333333333" as never;

function instruction(extra: number) {
  const tag = DEPOSIT_TAGS[0] ?? "";
  const bytes = new Uint8Array(16 + extra);
  for (let index = 0; index < 8; index += 1) bytes[index] = Number.parseInt(tag.slice(index * 2, index * 2 + 2), 16);
  bytes[8] = 5;
  return { program, accounts: [depositor, project], data: bytes };
}

describe("deposit instruction bytes", () => {
  it("trailing bytes are not a plain deposit", () => {
    expect(depositInstruction(instruction(1), program, project)).toEqual({ kind: "malformed", issue: "Unexpected deposit instruction" });
  });
  it("the exact layout still decodes", () => {
    expect(depositInstruction(instruction(0), program, project)).toEqual({ kind: "decoded", value: { index: 0, depositor, amount: 5n } });
  });
});
