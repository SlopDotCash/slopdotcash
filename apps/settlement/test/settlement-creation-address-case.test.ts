import { describe, expect, it } from "vitest";
import { isCreationOf } from "../src/chain/evm/factories.ts";
describe("creation address case", () => {
  it("a checksummed plan address still names its creation", () => {
    const plan = { from: "0xAbC0000000000000000000000000000000000001", to: "0xDeF0000000000000000000000000000000000002", data: "0x12", value: 0n } as never;
    const mined = { from: "0xabc0000000000000000000000000000000000001", to: "0xdef0000000000000000000000000000000000002", input: "0x12", value: 0n } as never;
    expect(isCreationOf(mined, plan)).toBe(true);
    expect(isCreationOf({ ...(mined as object), value: 1n } as never, plan)).toBe(false);
  });
});
