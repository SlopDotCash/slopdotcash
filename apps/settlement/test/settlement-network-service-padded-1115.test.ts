// spec/settlement/signer.md, "A signer stack signs only for its own networks, and production signs only enabled mainnets as the attester"
import { describe, expect, it } from "vitest";
import { networkKeyOf } from "../src/kernels/networks.ts";

type Service = Parameters<typeof networkKeyOf>[0];

describe("network service reading", () => {
  it("names the network for a padded, cased service", () => {
    expect(networkKeyOf(" BaseMainnet " as Service)).toBe("base-mainnet");
    expect(networkKeyOf("basemainnet" as Service)).toBe("base-mainnet");
    expect(networkKeyOf(" " as Service)).toBeUndefined();
    expect(networkKeyOf("NowhereMainnet" as Service)).toBeUndefined();
  });
});
