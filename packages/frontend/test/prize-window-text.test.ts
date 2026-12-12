// spec/settlement/prizePots.md, "Story: List funded prize pots"; spec/settlement/prizePots.md, "A pot is funded when it holds its stated amount"
import type { PrizePot } from "@repo/settlement/client";
import { describe, expect, it } from "vitest";
import { windowText } from "../src/screens/prizes/text.ts";

const day = 86_400;
const start = Date.UTC(2027, 0, 10) / 1000;
const pot = { windowStart: start, windowEnd: start + 21 * day } as unknown as PrizePot;

describe("prize window text", () => {
  it("names the start date while the window has not started", () => {
    expect(windowText(pot, start - day)).toBe("Starts Jan 10, 2027 · open until Jan 31, 2027");
  });

  it("reads open inside the window and closed after it", () => {
    expect(windowText(pot, start)).toBe("Open until Jan 31, 2027");
    expect(windowText(pot, start + 21 * day)).toBe("Window closed");
  });
});
