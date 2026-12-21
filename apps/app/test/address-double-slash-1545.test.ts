// spec/app/index.md, "The shell shows one route, opened from the address"
import { describe, expect, it } from "vitest";
import { canonicalAddress } from "../src/address.ts";

describe("canonicalAddress doubled slash", () => {
  it("canonicalises a doubled-slash address to the page it names", () => {
    expect(canonicalAddress("//", "", "")).toBe("/");
    expect(canonicalAddress("//", "?x=1", "")).toBe("/?x=1");
  });
  it("still leaves the canonical root address untouched", () => {
    expect(canonicalAddress("/", "", "")).toBeUndefined();
  });
});
