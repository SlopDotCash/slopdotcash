// spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms"
import { describe, expect, it } from "vitest";
import { addMinor, availableMinor, parsePositiveMinor, statusFromMinor } from "../src/sponsors/amounts.ts";

describe("sponsor programme amount accumulation", () => {
  it("keeps the available balance readable after accepted deposits accumulate past 39 digits", () => {
    const maxDeposit = parsePositiveMinor(((1n << 128n) - 1n).toString());
    expect(maxDeposit).toBeDefined();
    let deposited = "0";
    for (let i = 0; i < 3; i += 1) deposited = addMinor(deposited, maxDeposit as bigint);
    expect(deposited).toBe((((1n << 128n) - 1n) * 3n).toString());
    expect(availableMinor(deposited, "0", "0", "0")).toBe(((1n << 128n) - 1n) * 3n);
    expect(addMinor(deposited, 1n)).toBe((((1n << 128n) - 1n) * 3n + 1n).toString());
    expect(statusFromMinor("0", "0", "0", availableMinor(deposited, "0", "0", "0"))).toBe("active");
  });
});

describe("sponsor programme amount floor", () => {
  it("floors at zero instead of writing a negative balance the readers parse as zero anyway", () => {
    expect(addMinor("100", -150n)).toBe("0");
    expect(addMinor("100", -100n)).toBe("0");
    expect(addMinor("100", -40n)).toBe("60");
    expect(availableMinor(addMinor("100", -150n), "0", "0", "0")).toBe(0n);
  });
});
