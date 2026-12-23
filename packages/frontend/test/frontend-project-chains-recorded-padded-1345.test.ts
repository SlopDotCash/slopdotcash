// spec/frontend/projectLinks.md, "The project page names each vault network once, with its asset only when every vault on it agrees, and shows the website and X account only when present"
import { describe, expect, it } from "vitest";
import { projectChains } from "../src/kernels/projectLinks.ts";
const usdcBase = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const token = "0x1111111111111111111111111111111111111111";
const chainsOf = (project: unknown) => projectChains(project as Parameters<typeof projectChains>[0]);
describe("project chains recording spelling", () => {
  it("names a padded vault network the same as an ordinary one", () => {
    expect(chainsOf({ escrow: { deployments: [{ network: " Base-Mainnet ", asset: ` ${usdcBase} ` }] } })).toEqual([{ name: "Base", symbol: "USDC" }]);
    expect(chainsOf({
      rewardAsset: { network: " Robinhood ", address: ` ${token} `, symbol: " TOON " },
      escrow: { deployments: [{ network: "ROBINHOOD-MAINNET", asset: token }] },
    })).toEqual([{ name: "Robinhood Chain", symbol: "$TOON" }]);
    expect(chainsOf({ escrow: { deployments: [{ network: " Solana-Mainnet ", asset: " 11111111111111111111111111111111 " }] } })).toEqual([{ name: "Solana", symbol: "SOL" }]);
  });
  it("still names an ordinary vault network as before", () => {
    expect(chainsOf({ escrow: { deployments: [{ network: "base-mainnet", asset: usdcBase }] } })).toEqual([{ name: "Base", symbol: "USDC" }]);
    expect(chainsOf({ escrow: { deployments: [{ network: "base-mainnet", asset: usdcBase }, { network: "base-mainnet", asset: token }] } })).toEqual([{ name: "Base", symbol: null }]);
    expect(chainsOf({ escrow: { deployments: [{ network: "nowhere-mainnet", asset: usdcBase }] } })).toEqual([]);
    expect(chainsOf({})).toEqual([]);
  });
});
