// spec/fees/buybackRpc.md, "Operator qualification checks the expected Worker and an independent finalized block"
import { describe, expect, it } from "vitest";
import { requireSolanaProbeCandidate } from "../src/programs/feeTail.ts";

describe("requireSolanaProbeCandidate host", () => {
  it("reads a Helius host spelled with the DNS root dot as the same host", () => {
    expect(requireSolanaProbeCandidate("https://mainnet.helius-rpc.com./?api-key=x")).toBe("https://mainnet.helius-rpc.com/?api-key=x");
    expect(requireSolanaProbeCandidate("https://mainnet.helius-rpc.com/?api-key=x")).toBe("https://mainnet.helius-rpc.com/?api-key=x");
  });

  it("still refuses the bare domain, a lookalike suffix, and a double root dot", () => {
    expect(requireSolanaProbeCandidate("https://helius-rpc.com/")).toBeUndefined();
    expect(requireSolanaProbeCandidate("https://helius-rpc.com./")).toBeUndefined();
    expect(requireSolanaProbeCandidate("https://mainnet.helius-rpc.com.evil.example/")).toBeUndefined();
    expect(requireSolanaProbeCandidate("https://mainnet.helius-rpc.com../")).toBeUndefined();
    expect(requireSolanaProbeCandidate("http://mainnet.helius-rpc.com./")).toBeUndefined();
  });
});
