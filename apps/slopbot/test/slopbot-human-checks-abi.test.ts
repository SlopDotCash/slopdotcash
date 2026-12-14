import { describe, expect, it } from "vitest";
import { fieldsOf, storedFields } from "../src/humanChecks/abi.ts";

const id = `0x${"1".repeat(64)}`;
const requester = `0x${"2".repeat(40)}`;

describe("humanChecks abi fields", () => {
  it("validates stored fields instead of casting any JSON object", () => {
    const good = { checkId: id, requester, amount: "100", shareBps: 250 };
    expect(storedFields(JSON.stringify(good))).toEqual(good);
    expect(storedFields(JSON.stringify({ amount: 123, shareBps: "x", refund: "yes", extra: true }))).toBeUndefined();
    expect(storedFields(JSON.stringify({ amount: "-5" }))).toBeUndefined();
    expect(storedFields(JSON.stringify({ shareBps: 10_001 }))).toBeUndefined();
    expect(storedFields(JSON.stringify({ refund: true }))).toEqual({ refund: true });
  });

  it("refuses negative amounts and out-of-range shareBps from chain args", () => {
    const deposited = (amount: bigint, shareBps: number) =>
      fieldsOf("Deposited", { id, checkId: id, requester, amount, shareBps });
    expect(deposited(100n, 0)?.fields).toEqual({ checkId: id, requester, amount: "100", shareBps: 0 });
    expect(deposited(100n, 10_000)).toBeDefined();
    expect(deposited(-5n, 250)).toBeUndefined();
    expect(deposited(100n, 25_000)).toBeUndefined();
    expect(deposited(100n, Number.NaN)).toBeUndefined();
    expect(fieldsOf("FeesSwept", { amount: -1n })).toBeUndefined();
  });
});
