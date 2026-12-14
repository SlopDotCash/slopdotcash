import { describe, expect, it } from "vitest";
import { attesterLogicalId, type ReviewedConfig } from "./catalog.ts";

function configWithNetwork(network: string): ReviewedConfig {
  return { file: { name: "attester", vars: { PAYMENT_NETWORK: network } } } as unknown as ReviewedConfig;
}

describe("attesterLogicalId", () => {
  it.each([
    ["base-mainnet", "PaymentAttesterBaseMainnet"],
    ["BASE-MAINNET", "PaymentAttesterBaseMainnet"],
    ["Base-Mainnet", "PaymentAttesterBaseMainnet"],
    ["base_mainnet", "PaymentAttesterBaseMainnet"],
    ["solana-devnet", "PaymentAttesterSolanaDevnet"],
  ])("names the %s attester %s", (network, expected) => {
    expect(attesterLogicalId(configWithNetwork(network))).toBe(expected);
  });
});
