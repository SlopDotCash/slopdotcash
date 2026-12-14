import { describe, expect, test } from "vitest";
import { noStoreCacheControl } from "../src/commands/verifyLive.ts";

describe("verify-live no-store cache directive", () => {
  test("accepts the directive alone, in a list, and in another case", () => {
    for (const value of ["no-store", "private, no-store", "no-store, max-age=0", "NO-STORE"]) {
      expect(noStoreCacheControl.test(value)).toBe(true);
    }
  });

  test("refuses lookalike directives and quoted mentions", () => {
    for (const value of ["no-storex", "x-no-store", 'foo="no-store"', "public, max-age=60"]) {
      expect(noStoreCacheControl.test(value)).toBe(false);
    }
  });
});
