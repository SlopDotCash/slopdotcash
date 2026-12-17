import { describe, expect, it } from "vitest";
import { parseFoundryDurationMs } from "../runners.ts";

describe("parseFoundryDurationMs", () => {
  it("parses well-formed durations", () => {
    expect(parseFoundryDurationMs("1.5s")).toBe(1500);
    expect(parseFoundryDurationMs("250ms")).toBe(250);
    expect(parseFoundryDurationMs(".5s")).toBe(500);
    expect(parseFoundryDurationMs({ secs: 2, nanos: 500000000 })).toBe(2500);
  });
  it("returns 0 for malformed durations instead of NaN or a truncated parse", () => {
    expect(parseFoundryDurationMs(".s")).toBe(0);
    expect(parseFoundryDurationMs("1.2.3s")).toBe(0);
    expect(parseFoundryDurationMs({ secs: Number.NaN })).toBe(0);
  });
});
