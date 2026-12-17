import { describe, expect, it } from "vitest";
import { eventAt } from "../src/chain/evm/events.ts";
const entry = { kind: "malformed", at: { block: 1n, blockHash: `0x${"0".repeat(64)}`, transaction: `0x${"a".repeat(64)}`, index: 3 }, topic: undefined, reason: "WrongShape" };
describe("event transaction case",()=>{
  it("an escrow event is found by its transaction hash in any case",()=>{
    expect(eventAt([entry] as never, `0x${"A".repeat(64)}` as never, 3)).toBe(entry);
    expect(eventAt([entry] as never, `0x${"b".repeat(64)}` as never, 3)).toBeUndefined();
  });
});
