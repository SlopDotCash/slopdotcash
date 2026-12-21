// spec/frontend/projectLinks.md, "The project page names each vault network once, with its asset only when every vault on it agrees, and shows the website and X account only when present"
import { describe, expect, it } from "vitest";
import { projectChains } from "../src/kernels/projectLinks.ts";

const usdc = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";

describe("project chain spelling", () => {
  it("names the chain and asset for a capitalised network and padded asset", () => {
    const project = { escrow: { deployments: [{ network: " Base-Mainnet ", asset: ` ${usdc} ` }] } };
    expect(projectChains(project)).toEqual([{ name: "Base", symbol: "USDC" }]);
  });

  it("names a project's own token when its network is capitalised", () => {
    const address = "0x0088ce7905025c4b5ea1d49ab6179b6aaadb3b9c";
    const project = {
      rewardAsset: { network: " Robinhood ", address, symbol: "FLYAI" },
      escrow: { deployments: [{ network: "robinhood-mainnet", asset: ` ${address} ` }] },
    };
    expect(projectChains(project)).toEqual([{ name: "Robinhood Chain", symbol: "$FLYAI" }]);
  });

  it("still names ordinary chains and no chain for an unknown network", () => {
    expect(projectChains({ escrow: { deployments: [{ network: "base-mainnet", asset: usdc }] } })).toEqual([{ name: "Base", symbol: "USDC" }]);
    expect(projectChains({ escrow: { deployments: [{ network: "mars", asset: usdc }] } })).toEqual([]);
  });
});
