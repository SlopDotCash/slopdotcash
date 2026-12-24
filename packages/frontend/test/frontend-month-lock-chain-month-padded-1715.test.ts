import { describe, expect, it } from "vitest";
import { chainMonth, monthName } from "../src/wallets/owner/monthLockPeriods.ts";

describe("a lock month recorded in another spelling", () => {
  it("still parses padded and chain-form months", () => {
    expect(chainMonth(" 2026-12 ")).toBe(202612);
    expect(chainMonth("202612")).toBe(202612);
    expect(chainMonth("2026-01")).toBe(202601);
  });
  it("still refuses an invalid month and names an out-of-range period without throwing", () => {
    expect(() => chainMonth("2026-13")).toThrow(RangeError);
    expect(() => chainMonth("202613")).toThrow(RangeError);
    expect(monthName(202612)).toBe("December 2026");
    expect(monthName(202613)).toBe("\u2014");
  });
});
