import { describe, expect, it } from "vitest";
import { addressValueOf } from "../src/components/Address.tsx";
describe("address value", () => {
  it("a blank address offers no copy", () => {
    expect(addressValueOf("")).toBeUndefined();
    expect(addressValueOf("  ")).toBeUndefined();
  });
  it("a named address stands as given", () => {
    expect(addressValueOf("0xabc")).toBe("0xabc");
  });
});
