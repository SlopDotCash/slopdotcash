import { describe, expect, it, vi } from "vitest";
vi.mock("@repo/platform/chain/reviewed", () => ({ REVIEWED_PRIZE_FACTORIES: [], reviewedPrizeFactory: () => undefined }));
import { PRIZE_CREATED_TOPIC, prizeCreatedIn } from "../src/chain/evm/prizeFactory.ts";
const word = (address: string) => `0x${"0".repeat(24)}${address.slice(2)}`;
const factory = "0x1111111111111111111111111111111111111111" as never;
const prizeId = `0x${"a".repeat(64)}` as never;
const owner = "0x2222222222222222222222222222222222222222";
describe("zero prize creation", () => {
  it("a prize creation naming the zero vault is not read", () => {
    const zero = "0x0000000000000000000000000000000000000000";
    const logs = [{ address: factory, topics: [PRIZE_CREATED_TOPIC, prizeId, word(zero), word(owner)] }];
    expect(prizeCreatedIn(logs as never, factory, prizeId)).toBeUndefined();
    const vault = "0x3333333333333333333333333333333333333333";
    const good = [{ address: factory, topics: [PRIZE_CREATED_TOPIC, prizeId, word(vault), word(owner)] }];
    expect(prizeCreatedIn(good as never, factory, prizeId)).toEqual({ vault, owner });
  });
});
