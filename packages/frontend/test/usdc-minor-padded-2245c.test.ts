// spec/slopbot/humanChecks.md, "The fee follows only finalized contract events: revoke and expiry refund it whole, release and collection pay the split"
import { describe, expect, it } from "vitest";
import { usdc } from "../src/screens/checks/text.ts";

describe("usdc", () => {
  it("reads padded minor units as that amount", () => {
    expect(usdc(" 1500000 ")).toBe("1.5 USDC");
    expect(usdc(" 0 ")).toBe("0 USDC");
    expect(usdc(" 12a ")).toBe("12a");
  });

  it("still reads ordinary minor units", () => {
    expect(usdc("2000000")).toBe("2 USDC");
    expect(usdc("12a")).toBe("12a");
  });
});
