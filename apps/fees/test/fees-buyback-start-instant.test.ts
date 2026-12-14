// spec/fees/runtime.md, "The preflight refuses an incomplete live configuration"
import { describe, expect, it } from "vitest";
import { buybackStartMillis } from "../src/runtime/config.vibe";

describe("buybackStartMillis", () => {
  it("refuses an impossible calendar date instead of rolling it into the next month", () => {
    expect(buybackStartMillis("2026-02-30T00:00:00.000Z")).toBeUndefined();
    expect(buybackStartMillis("2026-04-31T00:00:00Z")).toBeUndefined();
    expect(buybackStartMillis("2026-02-29T00:00:00.000Z")).toBeUndefined();
    expect(buybackStartMillis("2026-13-01T00:00:00.000Z")).toBeUndefined();
    expect(buybackStartMillis("")).toBeUndefined();
    expect(buybackStartMillis(undefined)).toBeUndefined();
  });

  it("still reads a real UTC instant, with or without milliseconds", () => {
    expect(buybackStartMillis("2028-02-29T00:00:00.000Z")).toBe(Date.UTC(2028, 1, 29));
    expect(buybackStartMillis("2026-11-10T00:00:00Z")).toBe(Date.UTC(2026, 10, 10));
    expect(buybackStartMillis(" 2026-11-10T00:00:00.000Z ")).toBe(Date.UTC(2026, 10, 10));
  });
});
