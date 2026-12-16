// spec/ui/controls.md, "A disabled or busy control refuses activation and stays named"
import { describe, expect, it } from "vitest";
import { connectedAddress } from "../src/components/WalletChooser.tsx";
describe("connected wallet address", () => {
  it("a blank connected wallet address still offers the choice", () => {
    expect(connectedAddress("")).toBeUndefined();
    expect(connectedAddress("  ")).toBeUndefined();
    expect(connectedAddress(undefined)).toBeUndefined();
  });
  it("a named address stands as given", () => {
    expect(connectedAddress("0xabc")).toBe("0xabc");
  });
});
