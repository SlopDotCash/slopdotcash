// spec/slopbot/humanChecks.md, "The fee follows only finalized contract events: revoke and expiry refund it whole, release and collection pay the split"
import { describe, expect, it } from "vitest";
import { sharePercent } from "../src/screens/checks/text.ts";

describe("checker share percent", () => {
  it("bounds a non-finite or out-of-range share", () => {
    expect(sharePercent(Number.NaN)).toBe("0%");
    expect(sharePercent(Number.POSITIVE_INFINITY)).toBe("0%");
    expect(sharePercent(15_000)).toBe("100%");
    expect(sharePercent(-500)).toBe("0%");
  });

  it("still reads an ordinary share", () => {
    expect(sharePercent(2500)).toBe("25%");
    expect(sharePercent(3333)).toBe("33.33%");
    expect(sharePercent(0)).toBe("0%");
  });
});
