// spec/frontend/projectLinks.md, "The project page names each vault network once, with its asset only when every vault on it agrees, and shows the website and X account only when present"
import { describe, expect, it } from "vitest";
import { networkLabel } from "../src/kernels/assetText.ts";

describe("frontend network label", () => {
  it("a network named in another case still names its network", () => {
    expect(networkLabel("BASE-MAINNET")).toBe("Base");
    expect(networkLabel("Base-Sepolia")).toBe("Base Sepolia (test)");
    expect(networkLabel("SOLANA-DEVNET")).toBe("Solana Devnet (test)");
    expect(networkLabel("base-mainnet")).toBe("Base");
    expect(networkLabel("Custom-Net")).toBe("Custom-Net");
  });
});
