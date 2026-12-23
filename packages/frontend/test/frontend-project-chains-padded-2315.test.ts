// spec/frontend/projectLinks.md, "The project page names each vault network once, with its asset only when every vault on it agrees, and shows the website and X account only when present"
import { describe, expect, it } from "vitest";
import { projectChains } from "../src/kernels/projectLinks.ts";
const usdcBase = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const token = "0x1111111111111111111111111111111111111111";
describe("vault deployment recorded padded", () => {
  it("still names its chain and asset", () => {
    expect(projectChains({ escrow: { deployments: [{ network: " base-mainnet ", asset: ` ${usdcBase} ` }] } })).toEqual([{ name: "Base", symbol: "USDC" }]);
    expect(projectChains({ escrow: { deployments: [{ network: "BASE-MAINNET", asset: " 0x0000000000000000000000000000000000000000 " }] } })).toEqual([{ name: "Base", symbol: "ETH" }]);
    expect(
      projectChains({
        rewardAsset: { network: " robinhood ", address: ` ${token} `, symbol: "TOON" },
        escrow: { deployments: [{ network: " robinhood-mainnet ", asset: token }] },
      }),
    ).toEqual([{ name: "Robinhood Chain", symbol: "$TOON" }]);
  });
  it("still drops an unknown network, keeps Solana asset case and reads an ordinary deployment as before", () => {
    expect(projectChains({ escrow: { deployments: [{ network: "base-mainnet", asset: usdcBase }] }, securityBounty: { settlement: { deployments: [{ network: "base-mainnet", asset: usdcBase.toLowerCase() }] } } })).toEqual([{ name: "Base", symbol: "USDC" }]);
    expect(projectChains({ escrow: { deployments: [{ network: " nowhere-mainnet ", asset: usdcBase }] } })).toEqual([]);
    expect(projectChains({ escrow: { deployments: [{ network: " solana-mainnet ", asset: " epjfwdd5aufqssqem2qn1xzybapc8g4weggkzwytdt1v " }] } })).toEqual([{ name: "Solana", symbol: null }]);
    expect(projectChains({})).toEqual([]);
  });
});
