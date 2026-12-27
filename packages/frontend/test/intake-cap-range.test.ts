// spec/backend/intakeCap.md, "one whole number from 1 to 500, stored as slopbot.intakeCap; absent means off"
import { describe, expect, it } from "vitest";
import { slopbotSettings } from "../src/screens/projects/summary.ts";

const capOf = (intakeCap: number) =>
  slopbotSettings({ status: "active", record: { slopbot: { intakeCap } } } as never).intakeCap;

describe("frontend intake cap range", () => {
  it("reads a cap outside whole numbers from 1 to 500 as off", () => {
    expect(capOf(0)).toBe(0);
    expect(capOf(-1)).toBe(0);
    expect(capOf(501)).toBe(0);
    expect(capOf(12.5)).toBe(0);
  });
  it("still reads an ordinary cap in range", () => {
    expect(capOf(1)).toBe(1);
    expect(capOf(50)).toBe(50);
    expect(capOf(500)).toBe(500);
  });
});
