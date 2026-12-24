import { describe, expect, it } from "vitest";
import { batchPlan, callPlan, samePlannedCall } from "../src/wallets/owner/evmCalls.ts";

const from = `0x${"11".repeat(20)}`;
const to = `0x${"22".repeat(20)}`;

describe("call plan value", () => {
  it("canonicalises a leading-zero or uppercase-prefix value", () => {
    const plan = callPlan(from, 8453n, { to, data: "0xAB", value: "0x00" });
    expect(plan.value).toBe("0x0");
    expect(plan.data).toBe("0xab");
    expect(samePlannedCall(plan, from, 8453n, { to, data: "0xab", value: "0X0" })).toBe(true);
    expect(batchPlan(from, 8453n, [{ to, data: "0x", value: "0x010" }]).calls[0]?.value).toBe("0x10");
  });
  it("keeps an ordinary canonical value unchanged", () => {
    expect(callPlan(from, 8453n, { to, data: "0x", value: "0x10" }).value).toBe("0x10");
  });
});
