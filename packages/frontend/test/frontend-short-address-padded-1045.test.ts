// spec/fees/feeReport.md, "The report shows the latest 100 rows, finalized live totals per token as decimal strings, 24-hour state counts and each network's target"
import { describe, expect, it } from "vitest";
import { shortAddress } from "../src/screens/admin/feeReport.ts";

const address = "0x4200000000000000000000000000000000000006";

describe("short address recording spelling", () => {
  it("shortens a padded address the same as an ordinary one", () => {
    expect(shortAddress(` ${address} `)).toBe(shortAddress(address));
    expect(shortAddress(address)).toBe("0x4200…0006");
    expect(shortAddress(" 0xabc ")).toBe("0xabc");
  });

  it("still reads an address that is only padding as empty", () => {
    expect(shortAddress("   ")).toBe("");
  });
});
