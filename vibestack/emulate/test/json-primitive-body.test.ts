import { describe, expect, it } from "vitest";
import { tryParseJsonHeuristic } from "../server.ts";

describe("tryParseJsonHeuristic", () => {
  it("parses numeric and quoted-string primitives when primitives are enabled", () => {
    expect(tryParseJsonHeuristic("123", { primitives: true })).toBe(123);
    expect(tryParseJsonHeuristic("-1.5e3", { primitives: true })).toBe(-1500);
    expect(tryParseJsonHeuristic('"hello"', { primitives: true })).toBe("hello");
    expect(tryParseJsonHeuristic("hello", { primitives: true })).toBe("hello");
    expect(tryParseJsonHeuristic("123")).toBe("123");
  });
});
