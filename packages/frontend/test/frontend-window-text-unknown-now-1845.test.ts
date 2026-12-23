// spec/settlement/prizePots.md, "A pot is funded when it holds its stated amount"
import { describe, expect, it } from "vitest";
import { windowText } from "../src/screens/prizes/text.ts";
const potOf = (windowEnd: number) => ({ windowEnd }) as never;
describe("window text unknown time", () => {
  it("reads as unknown instead of closed for an unknown time", () => {
    for (const now of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(windowText(potOf(86_400), now)).toBe("Window state unknown");
    }
    for (const windowEnd of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(windowText(potOf(windowEnd), 0)).toBe("Window state unknown");
    }
  });
  it("still reads an ordinary window as before", () => {
    expect(windowText(potOf(86_400), 0)).toBe("Open until Jan 2, 1970");
    expect(windowText(potOf(86_400), 86_400)).toBe("Window closed");
  });
});
