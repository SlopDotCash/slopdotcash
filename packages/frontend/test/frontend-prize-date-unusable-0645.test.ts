import { describe, expect, it } from "vitest";
import { dateOf, lockText } from "../src/screens/prizes/text.ts";

describe("prize date text", () => {
  it("shows a dash for an instant that cannot be read", () => {
    expect(dateOf(Number.NaN)).toBe("—");
    expect(dateOf(Number.POSITIVE_INFINITY)).toBe("—");
    expect(dateOf(1e20)).toBe("—");
    expect(lockText({ payoutDeadline: Number.NaN } as never)).toContain("Locked until —");
  });

  it("still formats a usable instant", () => {
    expect(dateOf(0)).toBe("Jan 1, 1970");
  });
});
