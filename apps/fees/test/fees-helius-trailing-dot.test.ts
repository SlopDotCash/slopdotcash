// spec/fees/feeReport.md, "Only an administrator reads the fee report, and it never contains a signed transaction or secret"
import { describe, expect, it } from "vitest";
import { requireSolanaProbeCandidate } from "../src/programs/feeTail.ts";

describe("Solana probe candidate host canonicalisation", () => {
  it("accepts a Helius host spelled with a trailing root dot and returns the canonical host", () => {
    expect(requireSolanaProbeCandidate("https://x.helius-rpc.com./?api-key=k")).toBe("https://x.helius-rpc.com/?api-key=k");
    expect(requireSolanaProbeCandidate("https://x.helius-rpc.com/?api-key=k")).toBe("https://x.helius-rpc.com/?api-key=k");
  });

  it("still refuses the bare domain, a double trailing dot and lookalike hosts", () => {
    expect(requireSolanaProbeCandidate("https://helius-rpc.com./")).toBeUndefined();
    expect(requireSolanaProbeCandidate("https://x.helius-rpc.com../")).toBeUndefined();
    expect(requireSolanaProbeCandidate("https://evilhelius-rpc.com./")).toBeUndefined();
    expect(requireSolanaProbeCandidate("https://x.helius-rpc.com.evil.example/")).toBeUndefined();
  });
});
