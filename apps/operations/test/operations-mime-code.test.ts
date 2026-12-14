// spec/operations/notifications.md, "A failed or overdue case notice escalates once to a backup with current access"
import { describe, expect, it } from "vitest";
import { isBase64Code, isByte, isControl, isPrintableAscii } from "../src/notify/mime.ts";

describe("mail codes", () => {
  it("reads only whole codes as mail bytes and controls", () => {
    expect(isByte(1.5)).toBe(false);
    expect(isByte(Number.NaN)).toBe(false);
    expect(isByte(255)).toBe(true);
    expect(isPrintableAscii(65.5)).toBe(false);
    expect(isPrintableAscii(65)).toBe(true);
    expect(isControl(10.5)).toBe(false);
    expect(isControl(Number.NaN)).toBe(false);
    expect(isControl(10)).toBe(true);
    expect(isBase64Code(65.5)).toBe(false);
    expect(isBase64Code(65)).toBe(true);
  });
});
