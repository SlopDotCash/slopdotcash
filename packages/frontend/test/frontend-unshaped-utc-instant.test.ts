import { describe, expect, it } from "vitest";
import { parseUtcInstant } from "../src/screens/setup/proposal/form.ts";
describe("unshaped utc instant", () => {
  it("an unshaped date text names no UTC instant", () => {
    expect(parseUtcInstant("Jan 1, 2026")).toBeUndefined();
    expect(parseUtcInstant("2026-01-01T00:00")).toBe("2026-01-01T00:00:00.000Z");
    expect(parseUtcInstant("2026-01-01")).toBe("2026-01-01T00:00:00.000Z");
    expect(parseUtcInstant("2026-02-30T00:00")).toBeUndefined();
  });
});
