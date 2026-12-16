import { describe, expect, it } from "vitest";
import { networkFamilyOf } from "../src/components/NetworkMark.tsx";
describe("network family", () => {
  it("an unknown network wears no other network's mark", () => {
    expect(networkFamilyOf("Polygon")).toBeUndefined();
    expect(networkFamilyOf("")).toBeUndefined();
  });
  it("a known network keeps its family", () => {
    expect(networkFamilyOf("Base Sepolia")).toBe("Base");
    expect(networkFamilyOf("Solana")).toBe("Solana");
  });
});
