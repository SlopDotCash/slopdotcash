import { describe, expect, it } from "vitest";
import { randomToken } from "../server.ts";

describe("randomToken", () => {
  it("refuses a zero byte count instead of returning the bare prefix", () => {
    expect(() => randomToken("tok_", 0)).toThrow("positive integer");
  });
  it("still returns a token for a positive byte count", () => {
    expect(randomToken("tok_", 18).length).toBeGreaterThan("tok_".length);
  });
});
