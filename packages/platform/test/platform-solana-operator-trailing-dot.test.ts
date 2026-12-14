// spec: spec/settlement/solanaScan.md, "A fresh scan invocation verifies the selected endpoint's network"
import { describe, expect, it } from "vitest";
import { hostedSolanaOperator } from "../src/chain/solana.vibe";

describe("hostedSolanaOperator", () => {
  it("names the operator when the host carries its root dot", () => {
    expect(hostedSolanaOperator("https://api.mainnet-beta.solana.com./")).toBe("solana-public");
    expect(hostedSolanaOperator("https://solana-mainnet.g.alchemy.com./v2/key")).toBe("alchemy");
    expect(hostedSolanaOperator("https://mainnet.helius-rpc.com./?api-key=key")).toBe("helius");
  });

  it("still refuses lookalike and non-https endpoints", () => {
    expect(hostedSolanaOperator("https://api.mainnet-beta.solana.com.evil.example/")).toBeUndefined();
    expect(hostedSolanaOperator("https://evil-alchemy.com/")).toBeUndefined();
    expect(hostedSolanaOperator("http://api.mainnet-beta.solana.com/")).toBeUndefined();
  });
});
