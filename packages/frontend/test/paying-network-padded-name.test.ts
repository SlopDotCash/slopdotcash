// spec/settlement/signer.md, "A signer stack signs only for its own networks, and production signs only enabled mainnets as the attester"; spec/frontend/projections.md, "Pool funding is Funded, Withdrawn or points only"
import { describe, expect, it } from "vitest";
import { networkPays } from "../src/kernels/payingNetworks.ts";

describe("a padded recorded network name still names its paying network", () => {
  it("trims the recorded name before the network lookup", () => {
    expect(networkPays("base-sepolia")).toBe(true);
    expect(networkPays(" base-sepolia ")).toBe(true);
    expect(networkPays("\tsolana-devnet\n")).toBe(true);
  });

  it("still refuses names that are not networks", () => {
    expect(networkPays(" __proto__ ")).toBe(false);
    expect(networkPays("not-a-network")).toBe(false);
    expect(networkPays("")).toBe(false);
  });
});
