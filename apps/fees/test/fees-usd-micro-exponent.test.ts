import { describe, expect, it } from "vitest";
import { usdMicro } from "../src/kyber/swap.ts";

describe("fees USD micro conversion", () => {
  it("a USD amount in exponent notation is still a USD amount", () => {
    expect(usdMicro("1.5e3")).toBe(1_500_000_000n);
    expect(usdMicro("2E-2", "down")).toBe(20_000n);
    expect(usdMicro(1e21)).toBe(10n ** 27n);
    expect(usdMicro("0.0000001")).toBe(1n);
    expect(usdMicro("1e9999")).toBeUndefined();
  });
});
