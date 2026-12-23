// spec/settlement/signer.md, "A signer stack signs only for its own networks, and production signs only enabled mainnets as the attester"
import { describe, expect, it } from "vitest";
import { networkKeyOf } from "../src/kernels/networks.ts";
const keyOf = (service: string) => networkKeyOf(service as Parameters<typeof networkKeyOf>[0]);
describe("signer service recording spelling", () => {
  it("names a padded service the same as an ordinary one", () => {
    expect(keyOf(" Base Mainnet ")).toBe("base-mainnet");
    expect(keyOf("BASE_MAINNET")).toBe("base-mainnet");
    expect(keyOf("base-mainnet")).toBe(keyOf("BaseMainnet"));
    expect(keyOf(" Solana Devnet ")).toBe("solana-devnet");
    expect(keyOf(" EthereumMainnet ")).toBe("ethereum");
  });
  it("still names an ordinary service as before", () => {
    expect(keyOf("BaseMainnet")).toBe("base-mainnet");
    expect(keyOf("SolanaMainnet")).toBe("solana-mainnet");
    expect(keyOf("PolygonMainnet")).toBeUndefined();
    expect(keyOf("")).toBeUndefined();
  });
});
