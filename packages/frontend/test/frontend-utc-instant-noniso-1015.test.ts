import { describe, expect, it } from "vitest";
import { parseUtcInstant } from "../src/screens/setup/proposal/form.ts";

describe("parseUtcInstant spellings", () => {
  it("refuses a non-ISO spelling instead of reading it as local time", () => {
    expect(parseUtcInstant("Dec 1, 2026 10:00")).toBeUndefined();
    expect(parseUtcInstant("2026-12-01")).toBeUndefined();
    expect(parseUtcInstant("12/01/2026 10:00")).toBeUndefined();
  });

  it("keeps the supported UTC spellings", () => {
    expect(parseUtcInstant("2026-12-01T10:00")).toBe("2026-12-01T10:00:00.000Z");
    expect(parseUtcInstant("2026-12-01T10:00:30")).toBe("2026-12-01T10:00:30.000Z");
    expect(parseUtcInstant("2026-12-01T10:00:00.000Z")).toBe("2026-12-01T10:00:00.000Z");
    expect(parseUtcInstant("2026-12-01T17:00:00+07:00")).toBe("2026-12-01T10:00:00.000Z");
  });
});
