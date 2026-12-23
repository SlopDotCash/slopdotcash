// spec/frontend/projectLinks.md, "The project page names each vault network once, with its asset only when every vault on it agrees, and shows the website and X account only when present"
import { describe, expect, it } from "vitest";
import { type ChainProject, projectChains } from "../src/kernels/projectLinks.ts";
const usdc = "0x036cbd53842c5426634e7929541ec2318f3dcf7e";
const projectOf = (network: string, asset: string): ChainProject => ({ escrow: { deployments: [{ network, asset }] } });
describe("project chain recording spelling", () => {
  it("names a padded deployment the same as an ordinary one", () => {
    const ordinary = projectChains(projectOf("base-sepolia", usdc));
    const padded = projectChains(projectOf(" Base_Sepolia ", ` 0X${usdc.slice(2).toUpperCase()} `));
    expect(padded).toEqual(ordinary);
    expect(padded).toEqual([{ name: "Base testnet", symbol: "USDC" }]);
  });
  it("still names an ordinary deployment as before", () => {
    expect(projectChains(projectOf("base-sepolia", usdc))).toEqual([{ name: "Base testnet", symbol: "USDC" }]);
    expect(projectChains(projectOf("base-mainnet", "0x0000000000000000000000000000000000000000"))).toEqual([{ name: "Base", symbol: "ETH" }]);
    expect(projectChains(projectOf("nowhere", usdc))).toEqual([]);
    expect(projectChains({})).toEqual([]);
  });
});
