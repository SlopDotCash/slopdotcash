// spec/slopbot/humanChecks.md, "A deposit is the requester's exact amount within the fee and share bounds, and only while deposits are unpaused"
import { describe, expect, it } from "vitest";
import { sharePercent } from "../src/screens/checks/text.ts";

describe("sharePercent", () => {
  it("shows no percent for a share outside the basis-point range", () => {
    expect(sharePercent(Number.NaN)).toBe("—");
    expect(sharePercent(Number.POSITIVE_INFINITY)).toBe("—");
    expect(sharePercent(-500)).toBe("—");
    expect(sharePercent(15_000)).toBe("—");
    expect(sharePercent(2_500)).toBe("25%");
  });
});
