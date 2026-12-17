import { describe, expect, it } from "vitest";
import { findKey } from "../boat.ts";

describe("findKey inherited keys", () => {
  it("does not find Object.prototype members", () => {
    expect(findKey({ nested: {} }, "toString")).toBeUndefined();
    expect(findKey({ nested: {} }, "constructor")).toBeUndefined();
  });
  it("still finds own keys at any depth", () => {
    expect(findKey({ nested: { toString: "own" } }, "toString")).toBe("own");
    expect(findKey({ nested: { error: "boom" } }, "error")).toBe("boom");
  });
});
