import { describe, expect, it } from "vitest";
import { anchorDiscriminator } from "../src/chain/solana/instructions.ts";
import { prizeCreationsIn } from "../src/chain/solana/prize/creation.ts";
function fixture(prize: string) {
  const data = new Uint8Array(73);
  data.set(anchorDiscriminator("create_prize"), 0);
  const fetched = { transaction: { message: { version: "legacy", accountKeys: ["owner", "x", "y", "mint", prize, "program"], header: { requiredSignatures: 1 }, instructions: [{ programIndex: 5, accounts: [0, 1, 2, 3, 4], data }] } }, meta: { loadedWritable: [], loadedReadonly: [] } };
  const at = { program: "program", prize: () => "derived" };
  return prizeCreationsIn(fetched as never, at as never);
}
describe("prize creation account", () => {
  it("a prize creation naming another prize account is not read", () => {
    expect(fixture("other")).toHaveLength(0);
    expect(fixture("derived")).toHaveLength(1);
  });
});
