// spec/fees/feeReport.md, "The report shows the latest 100 rows, finalized live totals per token as decimal strings, 24-hour state counts and each network's target"
import { describe, expect, it } from "vitest";
import { convertedAmount, shortAddress } from "../src/screens/admin/feeReport.ts";
import { rewardNetwork } from "../src/screens/setup/fields/rewardAsset.ts";

describe("converted fee recording spelling", () => {
  it("reads a padded conversion in its reviewed token the same as an ordinary one", () => {
    const stablecoin = rewardNetwork("base")?.stablecoin;
    expect(stablecoin).toBeDefined();
    const address = stablecoin?.address ?? "";
    expect(convertedAmount(" Base ", ` ${address} `, " 1000000 ")).toBe(convertedAmount("base", address, "1000000"));
    expect(convertedAmount("base", address, "1000000")).toContain(stablecoin?.symbol ?? "");
    expect(convertedAmount("base", address, "1000000")).not.toContain("base units");
  });

  it("still reads an unreviewed token as base units of that token, and previews a padded address cleanly", () => {
    expect(convertedAmount(" Base ", " 0xtarget ", " 100 ")).toBe("100 base units of token 0xtarget");
    expect(shortAddress(" 0x1234567890abcdef ")).toBe(shortAddress("0x1234567890abcdef"));
    expect(shortAddress("0x1234567890abcdef")).toBe("0x1234…cdef");
    expect(shortAddress(" 0xabc ")).toBe("0xabc");
  });
});
