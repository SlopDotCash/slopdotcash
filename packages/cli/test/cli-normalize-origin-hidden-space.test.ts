import { describe, expect, test } from "vitest";
import { normalizeOrigin } from "../src/commands/verifyLive.ts";
describe("normalizeOrigin hidden characters", () => {
  test("an origin with hidden whitespace or backslashes is refused", () => {
    expect(normalizeOrigin("https://exa\tmple.com")).toBeUndefined();
    expect(normalizeOrigin("https://exa\nmple.com")).toBeUndefined();
    expect(normalizeOrigin("https:\\\\slop.cash")).toBeUndefined();
    expect(normalizeOrigin("https://slop.cash")).toBe("https://slop.cash");
    expect(normalizeOrigin(" https://slop.cash/ ")).toBe("https://slop.cash");
  });
});
